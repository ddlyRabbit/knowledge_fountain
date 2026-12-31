package co.societyofmind.learn

import android.app.Activity
import android.content.Context
import android.os.Build
import android.graphics.*
import android.graphics.pdf.PdfRenderer
import android.view.*
import android.widget.FrameLayout
import android.widget.OverScroller
import androidx.ink.authoring.*
import androidx.ink.brush.Brush
import androidx.ink.brush.StockBrushes
import androidx.ink.geometry.MutableVec
import androidx.ink.brush.InputToolType
import androidx.ink.strokes.MutableStrokeInputBatch
import androidx.ink.strokes.Stroke
import androidx.input.motionprediction.MotionEventPredictor
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.*

internal class Reader(context: Context, pdf: PdfRenderer, key: String, start: Int,
                      report: (Int, Int, List<Int>) -> Unit, private val changed: (JSONObject?) -> Unit,
                      private val gestureState:(Boolean)->Unit = {}, val readOnly:Boolean=false,
                      private val textTapped:(Int,JSONObject,Float)->Unit = {_,_,_->}) : FrameLayout(context) {
    val paper = Paper(context, pdf, key, start, report)
    private val live = InProgressStrokesView(context)
    private val predictor by lazy { MotionEventPredictor.newInstance(live) }
    private data class Origin(val page: Int, val frame: RectF)
    private class Mark(val data: JSONObject, val origin: Origin? = null, val stroke: Stroke? = null) {
        val page = data.getInt("page")
        val id = data.getString("inkId")
        // A saved stroke, converted once into a path in page-width units.
        var shape: StoredShape? = null
    }
    private class StoredShape(val aspect: Float, val path: Path?, val dot: PointF?, val width: Float, val paint: Paint)
    // Each page's finished ink is recorded once as a GPU display list and replayed
    // while panning and zooming; it is re-recorded after an edit or a large zoom change.
    private class PageInk(val node: RenderNode, val width: Float, val version: Long)
    private val pageInk = object : LinkedHashMap<Int, PageInk>(16, .75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Int, PageInk>): Boolean =
            (size > 12).also { if (it) eldest.value.node.discardDisplayList() }
    }
    // Only current/nearby pages live in the reader. The durable store owns all
    // other pages. RenderNode validity is page-local, so a remote change on
    // page N does not force every other visible page to re-record.
    private val byPage = LinkedHashMap<Int, MutableList<Mark>>()
    private val pageVersion = HashMap<Int, Long>()
    private val dirtyPages = HashMap<Int, Long>()
    internal val loadedPageCount get() = byPage.size
    internal fun pageLoaded(page: Int) = byPage.containsKey(page)
    private fun marksOn(page: Int): List<Mark> = byPage[page] ?: emptyList()
    private fun inkChanged(page: Int) {
        if (pageLoaded(page)) pageVersion[page] = (pageVersion[page] ?: 0L)+1
        paper.invalidate()
    }
    private val pending = mutableMapOf<InProgressStrokeId,Origin>()
    // Keep only the changes for the last 64 gestures, not snapshots of the
    // document (or snapshots of the whole working set).
    private data class PageEdit(val page:Int, val added:List<Mark>, val removed:List<Mark>)
    private class Gesture(val pages:MutableList<PageEdit>)
    private val history = ArrayDeque<Gesture>()
    private val future = ArrayDeque<Gesture>()
    var version = 0L
        private set
    private var savedVersion = 0L
    var ready = false
        private set
    private var pen = -1
    private var activeStroke: InProgressStrokeId? = null
    private var erasing = false
    private var partial = false
    private var eraseGrouped = false
    var fingerDrawing = false
    private var fingerStroke = false
    private var multiTouch = false
    private var lastPen = -1000L
    private var tool = "pen"
    private var color = Color.rgb(33,75,203)
    private var thickness = 1.8f
    var frozen = false
    private var cleanupPage:Int? = null
    val cleaning get() = cleanupPage!=null
    val busy get() = pending.isNotEmpty() || pen >= 0
    val dirty get() = version != savedVersion
    private val scroller = OverScroller(context)
    private var lastX = 0
    private var lastY = 0
    fun stopFling() = scroller.forceFinished(true)

    private val gestures = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e: MotionEvent) = true
        override fun onScroll(e: MotionEvent?, current: MotionEvent, x: Float, y: Float): Boolean {
            paper.pan(x,y)
            return true
        }
        // A finger tap on a cleaned-up text box edits its text. The pen still draws.
        override fun onSingleTapConfirmed(e: MotionEvent): Boolean {
            if(readOnly || frozen || cleaning || busy)return false
            val (index,bounds)=paper.pageAt(e.x,e.y) ?: return false
            val mark=marksOn(index+1).lastOrNull{
                it.data.optString("text").isNotEmpty() && cleanupHit(it.data,bounds,e.x,e.y,6*resources.displayMetrics.density)
            } ?: return false
            textTapped(index+1,mark.data,paper.measuredAspect(index+1))
            return true
        }
        override fun onDoubleTap(e: MotionEvent): Boolean {
            paper.scaleBy(if (doubled) 0.1f else 2f, e.x, e.y)
            doubled = !doubled
            return true
        }
        private var doubled = false
        override fun onFling(e: MotionEvent?, current: MotionEvent, vx: Float, vy: Float): Boolean {
            if (multiTouch) return false
            lastX = 0
            lastY = 0
            scroller.fling(0,0,-vx.toInt(),-vy.toInt(),-100000,100000,-100000,100000)
            postInvalidateOnAnimation()
            return true
        }
    })
    private val pinch = ScaleGestureDetector(context, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
        override fun onScale(d: ScaleGestureDetector): Boolean {
            paper.scaleBy(d.scaleFactor,d.focusX,d.focusY)
            return true
        }
    }).apply { isQuickScaleEnabled = false }

    override fun computeScroll() {
        if (scroller.computeScrollOffset()) {
            paper.pan((scroller.currX-lastX).toFloat(), (scroller.currY-lastY).toFloat())
            lastX = scroller.currX
            lastY = scroller.currY
            postInvalidateOnAnimation()
        }
    }

    init {
        addView(paper)
        addView(live)
        live.addFinishedStrokesListener(object : InProgressStrokesFinishedListener {
            override fun onStrokesFinished(strokes: Map<InProgressStrokeId, Stroke>) {
                for ((id,stroke) in strokes) {
                    val origin = pending.remove(id) ?: continue
                    localEdit(PageEdit(origin.page+1,listOf(Mark(record(origin,stroke),origin,stroke)),emptyList()))
                }
                live.removeFinishedStrokes(strokes.keys)
                if(!busy)gestureState(false)
            }
        })
        // The in-progress surface and committed strokes use the same viewport.
        paper.ink = { canvas, page, bounds -> drawPageInk(canvas, page + 1, bounds) }
    }

    // Use the same filled contours on commit, reload and web. Only the
    // transient, in-progress surface needs a live Jetpack renderer.
    internal fun drawMarks(canvas: Canvas, page: Int, bounds: RectF) {
        for (mark in marksOn(page)) drawStored(canvas,bounds,mark)
    }

    private fun drawPageInk(canvas: Canvas, page: Int, bounds: RectF) {
        if (marksOn(page).isEmpty()) return
        val width = bounds.width()
        if (!canvas.isHardwareAccelerated || width < 1f) { drawMarks(canvas, page, bounds); return }
        var ink = pageInk[page]
        val version = pageVersion[page] ?: 0L
        if (ink == null || ink.version != version || width / ink.width !in .67f..1.5f) {
            val node = ink?.node ?: RenderNode("ink-$page")
            node.setPosition(0, 0, ceil(width).toInt(), ceil(bounds.height()).toInt())
            val recording = node.beginRecording()
            try { drawMarks(recording, page, RectF(0f, 0f, width, bounds.height())) }
            finally { node.endRecording() }
            ink = PageInk(node, width, version)
            pageInk[page] = ink
        }
        val scale = width / ink.width
        canvas.save()
        canvas.translate(bounds.left, bounds.top)
        canvas.scale(scale, scale)
        canvas.drawRenderNode(ink.node)
        canvas.restore()
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        live.eagerInit()
        if (Build.VERSION.SDK_INT >= 35) setFastRefresh(true)
    }

    override fun onDetachedFromWindow() {
        activeStroke?.let { live.cancelStroke(it); pending.remove(it) }
        activeStroke = null
        pen = -1
        scroller.forceFinished(true)
        removeCallbacks(relaxRefresh)
        setFastRefresh(false)
        for (ink in pageInk.values) ink.node.discardDisplayList()
        pageInk.clear()
        super.onDetachedFromWindow()
    }

    fun beginCleanup(page:Int):Float {
        check(!busy && !dirty && !frozen && !cleaning && pageLoaded(page))
        val aspect=paper.measuredAspect(page)
        scroller.forceFinished(true)
        // One-click cleanup keeps the page visible; new pen input on any page
        // waits until the recognized text boxes have replaced the handwriting.
        cleanupPage=page
        return aspect
    }
    fun finishCleanup() {
        cleanupPage=null
        paper.invalidate()
    }
    fun insertCleanup(page:Int, copied:JSONArray, erased:JSONArray) {
        check(cleanupPage==page && pageLoaded(page) && !busy)
        val ids=HashSet<String>()
        val additions=cleanupMarks(page,copied,ids)
        require(erased.length() in 1..1600)
        val removed=ArrayList<Mark>()
        for(i in 0 until erased.length()){
            val id=erased.getString(i)
            require(ids.add(id))
            val mark=marksOn(page).firstOrNull{it.id==id} ?: error("Original ink changed")
            require(mark.data.getString("brush")=="pen" && mark.data.optString("tool")!="handwriting-cleanup")
            removed.add(mark)
        }
        localEdit(PageEdit(page,additions,removed))
    }
    fun textBox(page:Int, id:String):JSONObject? =
        marksOn(page).firstOrNull{it.id==id && it.data.optString("text").isNotEmpty()}?.data
    // New wording for one text box, as a single undo step.
    fun replaceText(page:Int, copy:JSONObject, oldId:String) {
        check(!readOnly && !frozen && !cleaning && !busy && pageLoaded(page))
        val old=marksOn(page).firstOrNull{it.id==oldId && it.data.optString("text").isNotEmpty()}
            ?: error("This text box changed on another device")
        require(copy.getString("text").length in 1..400)
        localEdit(PageEdit(page,cleanupMarks(page,JSONArray().put(copy),HashSet()),listOf(old)))
    }
    private fun cleanupMarks(page:Int, copied:JSONArray, ids:HashSet<String>):List<Mark> {
        require(copied.length() in 1..64)
        val additions=ArrayList<Mark>()
        for(i in 0 until copied.length()){
            val d=copied.getJSONObject(i)
            require(d.getInt("page")==page && d.getString("tool")=="handwriting-cleanup" && d.getString("brush")=="pen")
            val id=d.getString("inkId")
            require(java.util.UUID.fromString(id).toString()==id && ids.add(id) && marksOn(page).none{it.id==id})
            require(d.getLong("created")>=0L)
            require(d.getDouble("opacity")==1.0 && d.getDouble("width") in 0.000001..1.0)
            val color=d.getJSONArray("color")
            require(color.length()==3 && (0..2).all{color.getInt(it) in 0..255})
            val pts=d.getJSONArray("points");val samples=d.getJSONArray("samples")
            val rings=d.getJSONArray("outlines")
            require(pts.length() in 2..10000 && pts.length()%2==0 && samples.length()==pts.length()*2 && rings.length()==pts.length()-1)
            require((0 until pts.length()).all{pts.getDouble(it) in 0.0..1.0})
            require((0 until samples.length()).all{samples.getDouble(it).isFinite()})
            var coordinates=0
            for(j in 0 until rings.length()){
                val ring=rings.getJSONArray(j);coordinates+=ring.length()
                require(ring.length()>=6 && ring.length()%2==0 && coordinates<=150000)
                require((0 until ring.length()).all{ring.getDouble(it) in 0.0..1.0})
            }
            require(coordinates+pts.length()+samples.length()<150000)
            additions.add(Mark(d))
        }
        return additions
    }

    fun configure(mode: String, rgb: String, size: Float) {
        tool = mode
        color = Color.parseColor(rgb)
        thickness = size.coerceIn(.5f,6f)
    }

    private fun storedShape(mark: Mark, aspect: Float): StoredShape {
        mark.shape?.takeIf { it.aspect == aspect }?.let { return it }
        val d=mark.data
        val rgb=d.getJSONArray("color")
        val marker=d.optString("kind")=="Highlight"
        val alpha=(d.optDouble("opacity",1.0)*255).roundToInt().coerceIn(0,255)
        val quad=d.optJSONArray("quad")
        val outlines=d.optJSONArray("outlines")
        val points=quad?:d.getJSONArray("points")
        val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color=Color.argb(if(marker) min(alpha,95) else alpha,rgb.getInt(0),rgb.getInt(1),rgb.getInt(2))
            strokeCap=Paint.Cap.ROUND; strokeJoin=Paint.Join.ROUND
            style=if(quad!=null||outlines!=null) Paint.Style.FILL else Paint.Style.STROKE
        }
        // Page width is 1 unit, so the shape scales uniformly with the page.
        fun x(i:Int)=points.getDouble(i).toFloat()
        fun y(i:Int)=points.getDouble(i).toFloat()*aspect
        val shape=when {
            outlines!=null -> StoredShape(aspect,Path().apply {
                for(i in 0 until outlines.length()){
                    val ring=outlines.getJSONArray(i)
                    moveTo(ring.getDouble(0).toFloat(),ring.getDouble(1).toFloat()*aspect)
                    for(j in 2 until ring.length() step 2)
                        lineTo(ring.getDouble(j).toFloat(),ring.getDouble(j+1).toFloat()*aspect)
                    close()
                }
            },null,0f,paint)
            points.length()<2 -> StoredShape(aspect,null,null,0f,paint)
            points.length()==2 -> StoredShape(aspect,null,PointF(x(0),y(1)),d.getDouble("width").toFloat(),paint)
            else -> StoredShape(aspect,Path().apply {
                moveTo(x(0),y(1))
                for(i in 2 until points.length() step 2)lineTo(x(i),y(i+1))
                if(quad!=null)close()
            },null,d.getDouble("width").toFloat(),paint)
        }
        mark.shape=shape
        return shape
    }

    private fun drawStored(canvas:Canvas,bounds:RectF,mark:Mark) {
        val width=bounds.width()
        if(width<1f)return
        val shape=storedShape(mark,bounds.height()/width)
        if(shape.path==null&&shape.dot==null)return
        shape.paint.strokeWidth=max(shape.width,.5f/width)
        canvas.save(); canvas.translate(bounds.left,bounds.top); canvas.scale(width,width)
        shape.dot?.let{canvas.drawPoint(it.x,it.y,shape.paint)}
        shape.path?.let{canvas.drawPath(it,shape.paint)}
        canvas.restore()
    }

    private fun sorted(marks:MutableList<Mark>) {
        marks.sortWith(compareBy<Mark>({it.data.optLong("created")},{it.id}))
    }

    fun loadPage(page:Int, imported:JSONArray) {
        check(!busy)
        require(page>0 && page<=paper.pageCount)
        if (pageLoaded(page)) return
        check(page !in dirtyPages){"Finish retaining local ink before loading this page"}
        // The JS store drains the native durable queue before loading a page,
        // and retains dirty pages until their exact edits have been committed.
        val list = ArrayList<Mark>(imported.length())
        for(i in 0 until imported.length()) {
            val mark = Mark(imported.getJSONObject(i))
            require(mark.page==page)
            list.add(mark)
        }
        sorted(list)
        byPage[page]=list
        ready=true
        inkChanged(page)
    }

    fun retainPages(pages:Set<Int>):List<Int> {
        check(!busy)
        val evicted=byPage.keys.filter { it !in pages && it !in dirtyPages }
        for(page in evicted) {
            byPage.remove(page)
            pageVersion.remove(page)
            pageInk.remove(page)?.node?.discardDisplayList()
        }
        return evicted
    }

    // Changes from another device never become local undo steps.
    fun remoteInk(added:JSONArray,removed:JSONArray) {
        check(ready && !busy && !dirty)
        val ids=(0 until removed.length()).map { removed.getString(it) }.toSet()
        for ((page,list) in byPage) {
            if(list.removeAll { it.id in ids }) inkChanged(page)
        }
        // An undo must not silently revive ink another device erased.
        for (stack in listOf(history,future)) {
            for (gesture in stack) for(i in gesture.pages.indices) {
                val edit=gesture.pages[i]
                gesture.pages[i]=edit.copy(
                    added=edit.added.filter { it.id !in ids },
                    removed=edit.removed.filter { it.id !in ids })
            }
        }
        val additions=HashMap<Int,MutableList<Mark>>()
        for(i in 0 until added.length()) {
            val mark=Mark(added.getJSONObject(i))
            if(pageLoaded(mark.page))additions.getOrPut(mark.page){mutableListOf()}.add(mark)
        }
        for((page,incoming) in additions) {
            val list=byPage[page] ?: continue
            val existing=list.mapTo(HashSet()){it.id}
            val fresh=incoming.filter{existing.add(it.id)}
            if(fresh.isNotEmpty()){
                list.addAll(fresh)
                sorted(list)
                inkChanged(page)
            }
        }
    }

    private fun applyEdit(edit:PageEdit) {
        val list=byPage[edit.page]
        if(list!=null){
            val ids=edit.removed.map { it.id }.toSet()
            if(ids.isNotEmpty())list.removeAll{it.id in ids}
            if(edit.added.isNotEmpty())list.addAll(edit.added)
            sorted(list)
            inkChanged(edit.page)
        }
    }

    private fun commit(edits:List<PageEdit>) {
        val actual=edits.filter{it.added.isNotEmpty() || it.removed.isNotEmpty()}
        if(actual.isEmpty())return
        actual.forEach(::applyEdit)
        val added=JSONArray()
        val removed=JSONArray()
        version++
        for(edit in actual) {
            dirtyPages[edit.page]=version
            for(mark in edit.added)added.put(mark.data)
            for(mark in edit.removed)removed.put(JSONObject().put("id",mark.id).put("page",mark.page))
        }
        // Geometry objects are immutable; ownership passes to the I/O executor.
        // No JSON serialization, compression or durable writes on the UI thread.
        changed(JSONObject().put("version",version).put("added",added).put("removed",removed))
    }

    private fun mergeEdit(before:PageEdit, after:PageEdit):PageEdit {
        val adds=before.added.associateByTo(LinkedHashMap()) { it.id }
        val removes=before.removed.associateByTo(LinkedHashMap()) { it.id }
        for(mark in after.removed) if(adds.remove(mark.id)==null)removes[mark.id]=mark
        for(mark in after.added)adds[mark.id]=mark
        return PageEdit(before.page,adds.values.toList(),removes.values.toList())
    }

    private fun localEdit(edit:PageEdit, group:Boolean=false) {
        check(!readOnly){"This reader opened in read-only mode"}
        if(edit.added.isEmpty() && edit.removed.isEmpty())return
        if(group && eraseGrouped) {
            val last=history.last().pages
            val i=last.indexOfFirst { it.page==edit.page }
            if(i<0)last.add(edit) else last[i]=mergeEdit(last[i],edit)
        } else {
            history.addLast(Gesture(mutableListOf(edit)))
            if(history.size>64)history.removeFirst()
            if(group)eraseGrouped=true
        }
        future.clear()
        commit(listOf(edit))
    }

    // Delete-wins IDs are immutable. Undo/redo intentionally restoring a mark
    // creates a new ID, rather than bringing an old tombstoned ID back to life.
    private fun copyMark(data:JSONObject):JSONObject {
        val copy=JSONObject()
        val keys=data.keys()
        while(keys.hasNext()){val key=keys.next();copy.put(key,data.get(key))}
        return copy
    }
    private fun fresh(mark:Mark):Mark {
        val copy=copyMark(mark.data)
        copy.remove("id")
        copy.put("inkId",java.util.UUID.randomUUID().toString())
        return Mark(copy,mark.origin,mark.stroke).also{it.shape=mark.shape}
    }
    private fun inverse(gesture:Gesture):Gesture {
        val remapped=HashMap<String,Mark>()
        val edits=gesture.pages.map { e ->
            PageEdit(e.page,e.removed.map { mark ->
                fresh(mark).also { remapped[mark.id]=it }
            },e.added)
        }.toMutableList()
        // Other undo/redo entries referencing a restored stroke must now
        // address its new identity (draw A, erase A, undo erase, undo draw).
        fun remap(mark:Mark)=remapped[mark.id] ?: mark
        for(stack in listOf(history,future))for(entry in stack)for(i in entry.pages.indices) {
            val e=entry.pages[i]
            entry.pages[i]=e.copy(added=e.added.map(::remap),removed=e.removed.map(::remap))
        }
        return Gesture(edits)
    }

    fun undo() {
        check(!readOnly){"This reader opened in read-only mode"}
        val previous=history.removeLastOrNull()?:return
        val reversed=inverse(previous)
        future.addLast(reversed)
        commit(reversed.pages)
    }
    fun redo() {
        check(!readOnly){"This reader opened in read-only mode"}
        val next=future.removeLastOrNull()?:return
        val repeated=inverse(next)
        history.addLast(repeated)
        commit(repeated.pages)
    }
    fun saved(revision:Long) {
        savedVersion=maxOf(savedVersion,revision.coerceAtMost(version))
        dirtyPages.entries.removeAll { it.value<=savedVersion }
        changed(null)
    }

    private fun cleanupHit(d:JSONObject,bounds:RectF,x:Float,y:Float,radius:Float):Boolean {
        if(d.optString("tool")!="handwriting-cleanup")return false
        val outlines=d.getJSONArray("outlines")
        var l=1.0;var r=0.0;var t=1.0;var b=0.0
        for(i in 0 until outlines.length()){
            val ring=outlines.getJSONArray(i)
            for(j in 0 until ring.length() step 2){
                val px=ring.getDouble(j);val py=ring.getDouble(j+1)
                l=min(l,px);r=max(r,px);t=min(t,py);b=max(b,py)
            }
        }
        return x>=bounds.left+l*bounds.width()-radius && x<=bounds.left+r*bounds.width()+radius &&
                y>=bounds.top+t*bounds.height()-radius && y<=bounds.top+b*bounds.height()+radius
    }

    private fun erase(x: Float,y: Float) {
        val (page,bounds)=paper.pageAt(x,y)?:return
        fun distance(ax:Float,ay:Float,bx:Float,by:Float):Float {
            val dx=bx-ax;val dy=by-ay
            val t=if(dx*dx+dy*dy==0f)0f else ((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)
            return hypot(x-(ax+t.coerceIn(0f,1f)*dx),y-(ay+t.coerceIn(0f,1f)*dy))
        }
        val marks=marksOn(page+1)
        for(i in marks.lastIndex downTo 0){
            val mark=marks[i]
            val d=mark.data
            if(!erasable(d))continue
            val points=d.getJSONArray("points")
            val radius=10*resources.displayMetrics.density+(d.getDouble("width")*bounds.width()/2).toFloat()
            fun px(j:Int)=bounds.left+points.getDouble(j).toFloat()*bounds.width()
            fun py(j:Int)=bounds.top+points.getDouble(j).toFloat()*bounds.height()
            val hit=if(d.optString("tool")=="handwriting-cleanup")cleanupHit(d,bounds,x,y,radius) else if(points.length()==2)hypot(px(0)-x,py(1)-y)<radius else
                (2 until points.length() step 2).any{j->distance(px(j-2),py(j-1),px(j),py(j+1))<radius}
            if(hit){
                localEdit(PageEdit(page+1,emptyList(),listOf(mark)))
                return
            }
        }
    }

    private fun erasable(d: JSONObject): Boolean {
        return d.has("inkId")
    }
    private val partialRadius get() = 12*resources.displayMetrics.density

    // Holding the S Pen button removes only the ink under the pen. A cut stroke
    // becomes new strokes; a cut PDF ink annotation is replaced by new marks.
    private fun erasePart(x: Float, y: Float) {
        val (page,bounds)=paper.pageAt(x,y)?:return
        fun distance(ax:Float,ay:Float,bx:Float,by:Float):Float {
            val dx=bx-ax;val dy=by-ay
            val t=if(dx*dx+dy*dy==0f)0f else ((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)
            return hypot(x-(ax+t.coerceIn(0f,1f)*dx),y-(ay+t.coerceIn(0f,1f)*dy))
        }
        val removed=mutableListOf<Mark>()
        val added=mutableListOf<Mark>()
        for(mark in marksOn(page+1)){
            val d=mark.data
            val points=d.optJSONArray("points")
            if(!erasable(d)||d.has("quad")||points==null||points.length()<2)continue
            if(d.optString("tool")=="handwriting-cleanup"){
                if(cleanupHit(d,bounds,x,y,partialRadius))removed.add(mark)
                continue
            }
            val n=points.length()/2
            val radius=partialRadius+(d.getDouble("width")*bounds.width()/2).toFloat()
            fun px(j:Int)=bounds.left+points.getDouble(2*j).toFloat()*bounds.width()
            fun py(j:Int)=bounds.top+points.getDouble(2*j+1).toFloat()*bounds.height()
            val keep=BooleanArray(n){j->hypot(px(j)-x,py(j)-y)>=radius}
            // A long segment can cross the eraser with both ends outside it.
            val breakBefore=BooleanArray(n){j->j>0&&keep[j]&&keep[j-1]&&distance(px(j-1),py(j-1),px(j),py(j))<radius}
            if(keep.all{it}&&breakBefore.none{it})continue
            removed.add(mark)
            val runs=mutableListOf<MutableList<Int>>()
            for(j in 0 until n){
                if(!keep[j])continue
                if(runs.isEmpty()||breakBefore[j]||!keep[j-1])runs.add(mutableListOf())
                runs.last().add(j)
            }
            for(run in runs){
                if(run.size<2)continue
                val restored=if(mark.stroke==null) restoreForCut(d) else null
                val stroke=mark.stroke ?: restored?.second
                val origin=mark.origin ?: restored?.first
                if(stroke!=null&&origin!=null&&stroke.inputs.size==n){
                    val inputs=MutableStrokeInputBatch()
                    for(j in run)inputs.add(stroke.inputs[j])
                    val piece=Stroke(stroke.brush,inputs)
                    added.add(Mark(record(origin,piece),origin,piece))
                }else{
                    val copy=copyMark(d)
                    copy.remove("id");copy.remove("popupRef")
                    val subset=JSONArray()
                    for(j in run){subset.put(points.getDouble(2*j));subset.put(points.getDouble(2*j+1))}
                    if(d.has("inkId")){
                        copy.put("inkId",java.util.UUID.randomUUID().toString())
                        val samples=JSONArray();val rings=JSONArray()
                        val oldSamples=d.getJSONArray("samples")
                        val oldRings=d.getJSONArray("outlines")
                        for(j in run){
                            for(k in 0..3)samples.put(oldSamples[4*j+k])
                            // Web nib records a cap followed by the strip to its previous point.
                            rings.put(oldRings[if(j==0) 0 else 2*j-1])
                            if(j!=run.first())rings.put(oldRings[2*j])
                        }
                        copy.put("samples",samples).put("outlines",rings)
                    }
                    added.add(Mark(copy.put("points",subset)))
                }
            }
        }
        if(removed.isNotEmpty())localEdit(PageEdit(page+1,added,removed),group=true)
    }

    // Hover preview: the brush size and colour, or the eraser area, under the S Pen tip.
    private var hoverX = 0f
    private var hoverY = 0f
    private var hoverKind = ""
    internal val hoverShown get() = hoverKind.isNotEmpty()
    private val cursor = object : View(context) {
        private val fill = Paint(Paint.ANTI_ALIAS_FLAG)
        private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
        override fun onDraw(canvas: Canvas) {
            if (hoverKind.isEmpty()) return
            val density = resources.displayMetrics.density
            val bounds = paper.pageAt(hoverX, hoverY)?.second
            when (hoverKind) {
                "pen", "highlight" -> {
                    val marker = hoverKind == "highlight"
                    val width = bounds?.let { max(1f, it.width() * (if (marker) 14f else thickness)/612f) } ?: (2*density)
                    fill.color = if (marker) 0x66ffca00 else ((color and 0x00ffffff) or 0xb0000000.toInt())
                    canvas.drawCircle(hoverX, hoverY, max(width/2, 1.5f*density), fill)
                    ring.color = 0x99ffffff.toInt(); ring.strokeWidth = density
                    canvas.drawCircle(hoverX, hoverY, max(width/2, 1.5f*density) + density/2, ring)
                }
                else -> {
                    val radius = if (hoverKind == "partial") partialRadius else 10*density
                    ring.strokeWidth = 1.5f*density
                    ring.color = 0xcc1f2937.toInt(); canvas.drawCircle(hoverX, hoverY, radius, ring)
                    ring.strokeWidth = density
                    ring.color = 0xccffffff.toInt(); canvas.drawCircle(hoverX, hoverY, radius + 1.5f*density, ring)
                }
            }
        }
    }
    init { addView(cursor) }
    private fun hideHover() { if (hoverKind.isNotEmpty()) { hoverKind = ""; cursor.invalidate() } }

    override fun dispatchHoverEvent(e: MotionEvent): Boolean {
        val type = e.getToolType(0)
        if (type == MotionEvent.TOOL_TYPE_STYLUS || type == MotionEvent.TOOL_TYPE_ERASER) {
            lastPen = e.eventTime
            if (e.actionMasked == MotionEvent.ACTION_HOVER_EXIT || frozen || !ready || readOnly) hideHover() else {
                hoverX = e.x; hoverY = e.y
                hoverKind = when {
                    e.buttonState and MotionEvent.BUTTON_STYLUS_PRIMARY != 0 -> "partial"
                    type == MotionEvent.TOOL_TYPE_ERASER || tool == "erase" -> "erase"
                    tool == "highlight" -> "highlight"
                    else -> "pen"
                }
                cursor.invalidate()
                boostRefreshRate()
            }
        }
        return super.dispatchHoverEvent(e)
    }

    // Ask for the display's fastest refresh rate (120 Hz on the S8 Ultra) while the
    // reader is in use. Android 15+ takes a per-view vote that applies only while
    // the view is drawing; older versions request the window's fastest mode and
    // drop the request after a short pause.
    private var fastRefresh = false
    private val relaxRefresh = Runnable { setFastRefresh(false) }
    private fun boostRefreshRate() {
        if (Build.VERSION.SDK_INT >= 35) return
        if (!fastRefresh) setFastRefresh(true)
        removeCallbacks(relaxRefresh)
        postDelayed(relaxRefresh, 2500)
    }
    private fun setFastRefresh(on: Boolean) {
        if (Build.VERSION.SDK_INT >= 35) {
            val rate = if (on) View.REQUESTED_FRAME_RATE_CATEGORY_HIGH else View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT
            paper.requestedFrameRate = rate; live.requestedFrameRate = rate; cursor.requestedFrameRate = rate
            fastRefresh = on
            return
        }
        val window = (context as? Activity)?.window ?: return
        val current = display?.mode ?: return
        val mode = if (on) display.supportedModes
            .filter { it.physicalWidth == current.physicalWidth && it.physicalHeight == current.physicalHeight }
            .maxByOrNull { it.refreshRate } else null
        val id = mode?.modeId ?: 0
        if (window.attributes.preferredDisplayModeId != id) {
            window.attributes = window.attributes.apply { preferredDisplayModeId = id }
        }
        fastRefresh = on
    }

    private var fingerNavigation=false
    private fun cancelFingerNavigation(e:MotionEvent){
        if(!fingerNavigation)return
        fingerNavigation=false
        val cancel=MotionEvent.obtain(e)
        try{cancel.action=MotionEvent.ACTION_CANCEL;pinch.onTouchEvent(cancel);gestures.onTouchEvent(cancel)}
        finally{cancel.recycle()}
    }
    private var downX = 0f
    private var downY = 0f

    // A deliberate one-finger swipe turns a page. Longer drags can still
    // reposition a magnified page, and a pinch must never turn one.
    private fun swipe(e: MotionEvent): Boolean {
        if (paper.continuous || multiTouch || e.actionMasked != MotionEvent.ACTION_UP ||
            e.getToolType(0) != MotionEvent.TOOL_TYPE_FINGER || e.eventTime - e.downTime > 600) return false
        val dx = e.x - downX
        val density = resources.displayMetrics.density
        if (abs(dx) < (width * .13f).coerceIn(44f * density, 96f * density) ||
            abs(dx) < abs(e.y - downY) * 1.6f) return false
        cancelFingerNavigation(e)
        paper.turnPage(if (dx < 0) 1 else -1)
        return true
    }

    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        if (frozen || cleaning) return true
        boostRefreshRate()
        val index = e.actionIndex
        val action = e.actionMasked
        if (action == MotionEvent.ACTION_DOWN || action == MotionEvent.ACTION_POINTER_DOWN) {
            scroller.forceFinished(true)
            val type = e.getToolType(index)
            if (action == MotionEvent.ACTION_DOWN) {
                downX = e.x
                downY = e.y
                multiTouch = false
            } else {
                multiTouch = true
                if (pen >= 0 && fingerStroke) {
                    // Hand a second contact to the scale detector without leaving a stray stroke.
                    activeStroke?.let { live.cancelStroke(it, e); pending.remove(it) }
                    pen = -1
                    activeStroke = null
                    if (!busy) gestureState(false)
                    fingerNavigation = true
                    val down = MotionEvent.obtain(e.downTime, e.eventTime, MotionEvent.ACTION_DOWN, e.x, e.y, 0)
                    try { pinch.onTouchEvent(down); gestures.onTouchEvent(down) } finally { down.recycle() }
                }
            }
            val finger = type == MotionEvent.TOOL_TYPE_FINGER && fingerDrawing &&
                action == MotionEvent.ACTION_DOWN && e.eventTime - lastPen > 180
            if (!readOnly && ready && pen < 0 && (finger || type == MotionEvent.TOOL_TYPE_STYLUS || type == MotionEvent.TOOL_TYPE_ERASER)) {
                val x = e.getX(index)
                val y = e.getY(index)
                val (page,bounds) = paper.pageAt(x,y) ?: return true
                // Navigation remains enabled while a newly visible page is
                // loaded, but do not draw over unknown cached ink.
                if(!pageLoaded(page+1))return true
                cancelFingerNavigation(e)
                pen = e.getPointerId(index)
                gestureState(true)
                fingerStroke = finger
                if (!finger) lastPen = e.eventTime
                partial = type == MotionEvent.TOOL_TYPE_STYLUS &&
                    e.buttonState and MotionEvent.BUTTON_STYLUS_PRIMARY != 0
                erasing = partial || type == MotionEvent.TOOL_TYPE_ERASER || tool == "erase"
                eraseGrouped = false
                hideHover()
                requestUnbufferedDispatch(e)
                if (partial) erasePart(x,y) else if (erasing) erase(x,y) else {
                    val marker = tool == "highlight"
                    val brush = Brush.createWithColorIntArgb(
                        if (marker) StockBrushes.highlighter() else StockBrushes.pressurePen(),
                        if (marker) 0x66ffca00 else color,
                        max(1f, bounds.width() * (if (marker) 14f else thickness)/612f), .1f)
                    if (!fingerStroke && e.pointerCount == 1) predictor.record(e)
                    val id = live.startStroke(e, pen, brush)
                    pending[id] = Origin(page,RectF(bounds))
                    activeStroke = id
                }
                return true
            }
        }
        if (pen >= 0) {
            if (!fingerStroke) lastPen = e.eventTime
            val i = e.findPointerIndex(pen)
            if (action == MotionEvent.ACTION_CANCEL || i == -1 ||
                (action == MotionEvent.ACTION_POINTER_UP && i == index && e.flags and MotionEvent.FLAG_CANCELED != 0)) {
                if (!erasing) {
                    activeStroke?.let { id ->
                        live.cancelStroke(id, e)
                        pending.remove(id)
                    }
                }
                pen = -1
                activeStroke = null
                if(!busy)gestureState(false)
            } else if (action == MotionEvent.ACTION_MOVE) {
                if (partial) {
                    // Batched samples matter here: fast strokes would otherwise skip ink.
                    for (h in 0 until e.historySize) erasePart(e.getHistoricalX(i,h),e.getHistoricalY(i,h))
                    erasePart(e.getX(i),e.getY(i))
                } else if (erasing) {
                    for(h in 0 until e.historySize)erase(e.getHistoricalX(i,h),e.getHistoricalY(i,h))
                    erase(e.getX(i),e.getY(i))
                } else {
                    val prediction = if (!fingerStroke && e.pointerCount == 1) {
                        predictor.record(e)
                        predictor.predict()
                    } else null
                    try { activeStroke?.let { live.addToStroke(e,pen,it,prediction) } }
                    finally { prediction?.recycle() }
                }
            } else if ((action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_POINTER_UP) && i == index) {
                if (!erasing) {
                    if (!fingerStroke && e.pointerCount == 1) predictor.record(e)
                    activeStroke?.let { live.finishStroke(e,pen,it) }
                }
                pen = -1
                activeStroke = null
                if(!busy)gestureState(false)
            }
            return true
        }
        // Fingers navigate. Suppress palm motion while the tip is hovering or just lifted.
        if(action==MotionEvent.ACTION_DOWN)fingerNavigation=e.eventTime-lastPen>180&&pending.isEmpty()&&e.getToolType(index)!=MotionEvent.TOOL_TYPE_STYLUS&&e.getToolType(index)!=MotionEvent.TOOL_TYPE_ERASER
        if(fingerNavigation){
            if(e.eventTime-lastPen<=180||pending.isNotEmpty())cancelFingerNavigation(e)
            else{
                if (swipe(e)) return true
                pinch.onTouchEvent(e);gestures.onTouchEvent(e)
                if(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL)fingerNavigation=false
            }
        }
        return true
    }


    // Normalized page coordinates let PDF.js apply CropBox and rotation on export.
    // Rebuild only when cutting a native stroke. Rendering uses the saved
    // outline, so brush changes between releases cannot change existing ink.
    private fun restoreForCut(d:JSONObject):Pair<Origin,Stroke>? {
        val native=d.optJSONObject("native") ?: return null
        val frame=native.getJSONArray("frame")
        val origin=Origin(d.getInt("page")-1,RectF(frame.getDouble(0).toFloat(),frame.getDouble(1).toFloat(),
            frame.getDouble(2).toFloat(),frame.getDouble(3).toFloat()))
        val brush=Brush.createWithColorIntArgb(
            if(d.getString("brush")=="highlight") StockBrushes.highlighter() else StockBrushes.pressurePen(),
            native.getInt("argb"),native.getDouble("size").toFloat(),native.getDouble("epsilon").toFloat())
        val raw=native.getJSONArray("xy")
        val samples=d.getJSONArray("samples")
        val inputs=MutableStrokeInputBatch()
        val tool=when(d.optString("tool")){
            "InputToolType.STYLUS" -> InputToolType.STYLUS
            "InputToolType.MOUSE" -> InputToolType.MOUSE
            "InputToolType.TOUCH" -> InputToolType.TOUCH
            else -> InputToolType.UNKNOWN
        }
        for(i in 0 until raw.length()/2)inputs.add(tool,raw.getDouble(i*2).toFloat(),raw.getDouble(i*2+1).toFloat(),
            samples.getLong(i*4),native.getDouble("unit").toFloat(),samples.getDouble(i*4+1).toFloat(),
            samples.getDouble(i*4+2).toFloat(),samples.getDouble(i*4+3).toFloat())
        return origin to Stroke(brush,inputs)
    }

    private fun record(origin:Origin,stroke:Stroke):JSONObject {
        val frame=origin.frame
        val points=JSONArray();val samples=JSONArray();val xy=JSONArray()
        fun x(v:Float)=((v-frame.left)/frame.width()).toDouble()
        fun y(v:Float)=((v-frame.top)/frame.height()).toDouble()
        for(i in 0 until stroke.inputs.size){
            val p=stroke.inputs[i]
            points.put(x(p.x).coerceIn(0.0,1.0)).put(y(p.y).coerceIn(0.0,1.0))
            xy.put(p.x.toDouble()).put(p.y.toDouble())
            samples.put(p.elapsedTimeMillis).put(p.pressure.toDouble())
                .put(p.tiltRadians.toDouble()).put(p.orientationRadians.toDouble())
        }
        val mesh=stroke.shape
        val outlines=JSONArray()
        val v=MutableVec()
        for(group in 0 until mesh.getRenderGroupCount()){
            for(index in 0 until mesh.getOutlineCount(group)){
                val ring=JSONArray()
                for(vertex in 0 until mesh.getOutlineVertexCount(group,index)){
                    mesh.populateOutlinePosition(group,index,vertex,v)
                    ring.put(x(v.x)).put(y(v.y))
                }
                if(ring.length()>=6)outlines.put(ring)
            }
        }
        val rgb=stroke.brush.colorIntArgb
        val native=JSONObject().put("xy",xy).put("unit",stroke.inputs[0].strokeUnitLengthCm.toDouble())
            .put("frame",JSONArray(listOf(frame.left,frame.top,frame.right,frame.bottom)))
            .put("argb",rgb).put("size",stroke.brush.size.toDouble()).put("epsilon",stroke.brush.epsilon.toDouble())
        return JSONObject().put("page",origin.page+1).put("points",points)
            .put("inkId",java.util.UUID.randomUUID().toString()).put("created",System.currentTimeMillis())
            .put("tool",stroke.inputs[0].toolType.toString()).put("native",native)
            .put("brush",if(Color.alpha(rgb)<255)"highlight" else "pen")
            .put("samples",samples).put("outlines",outlines)
            .put("width",(stroke.brush.size/frame.width()).toDouble())
            .put("color",JSONArray(listOf(Color.red(rgb),Color.green(rgb),Color.blue(rgb))))
            .put("opacity",Color.alpha(rgb)/255.0)
    }
}
