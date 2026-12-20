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
                      report: (Int, Int) -> Unit, private val changed: () -> Unit) : FrameLayout(context) {
    val paper = Paper(context, pdf, key, start, report)
    private val live = InProgressStrokesView(context)
    private val predictor by lazy { MotionEventPredictor.newInstance(live) }
    private data class Origin(val page: Int, val frame: RectF)
    private class Mark(val data: JSONObject, val origin: Origin? = null, val stroke: Stroke? = null) {
        val page = data.optInt("page")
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
    private var inkVersion = 0L
    private var indexedVersion = -1L
    private val byPage = HashMap<Int, MutableList<Mark>>()
    private fun marksOn(page: Int): List<Mark> {
        if (indexedVersion != inkVersion) {
            byPage.clear()
            for (mark in marks) byPage.getOrPut(mark.page) { mutableListOf() }.add(mark)
            indexedVersion = inkVersion
        }
        return byPage[page] ?: emptyList()
    }
    private fun inkChanged() { inkVersion++; paper.invalidate() }
    private val pending = mutableMapOf<InProgressStrokeId,Origin>()
    private val marks = mutableListOf<Mark>()
    private val history = ArrayDeque<List<Mark>>()
    private val future = ArrayDeque<List<Mark>>()
    private val originals = mutableMapOf<String, JSONObject>()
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
    private var lastPen = -1000L
    private var tool = "pen"
    private var color = Color.rgb(33,75,203)
    private var thickness = 1.8f
    var frozen = false
    val busy get() = pending.isNotEmpty() || pen >= 0
    val dirty get() = version != savedVersion
    private val scroller = OverScroller(context)
    private var lastX = 0
    private var lastY = 0
    private val gestures = GestureDetector(context, object : GestureDetector.SimpleOnGestureListener() {
        override fun onDown(e: MotionEvent) = true
        override fun onScroll(e: MotionEvent?, current: MotionEvent, x: Float, y: Float): Boolean {
            paper.pan(x,y)
            return true
        }
        override fun onDoubleTap(e: MotionEvent): Boolean {
            paper.scaleBy(if (doubled) 0.1f else 2f, e.x, e.y)
            doubled = !doubled
            return true
        }
        private var doubled = false
        override fun onFling(e: MotionEvent?, current: MotionEvent, vx: Float, vy: Float): Boolean {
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
                    edit { marks.add(Mark(record(origin,stroke),origin,stroke)) }
                }
                live.removeFinishedStrokes(strokes.keys)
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
        if (ink == null || ink.version != inkVersion || width / ink.width !in .67f..1.5f) {
            val node = ink?.node ?: RenderNode("ink-$page")
            node.setPosition(0, 0, ceil(width).toInt(), ceil(bounds.height()).toInt())
            val recording = node.beginRecording()
            try { drawMarks(recording, page, RectF(0f, 0f, width, bounds.height())) }
            finally { node.endRecording() }
            ink = PageInk(node, width, inkVersion)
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

    private val recoveredDeletes = mutableSetOf<String>()

    // Late imports belong to the original document in every undo state.
    fun appendMarks(imported:JSONArray) {
        val added = mutableListOf<Mark>()
        for (i in 0 until imported.length()) {
            val data = imported.getJSONObject(i)
            val id = data.getString("id")
            originals[id] = data
            if (id !in recoveredDeletes) added.add(Mark(data))
        }
        if (added.isEmpty()) return
        marks.addAll(0, added)
        for (stack in listOf(history, future)) {
            for (i in stack.indices) stack[i] = added + stack[i]
        }
        inkChanged()
    }

    // Changes from another device must not become local undo steps.
    fun remoteInk(added:JSONArray,removed:JSONArray) {
        check(ready && !busy && !dirty)
        val ids=(0 until removed.length()).map{ removed.getString(it) }.toSet()
        fun retained(mark:Mark)=mark.data.optString("inkId") !in ids
        for(id in ids) originals.remove(id)
        for(i in 0 until added.length())recoveredDeletes.remove(added.getJSONObject(i).getString("id"))
        marks.removeAll { !retained(it) }
        for(stack in listOf(history,future)){
            for(i in stack.indices)stack[i]=stack[i].filter(::retained)
        }
        appendMarks(added)
        marks.sortBy { it.data.optLong("created") }
        inkChanged()
    }

    fun loadMarks(imported:JSONArray, recovered:JSONObject?) {
        check(!ready)
        recovered?.optJSONArray("deleted")?.let { a ->
            for (i in 0 until a.length()) {
                val deletion = a.getJSONObject(i)
                val id = deletion.getString("id")
                recoveredDeletes.add(id)
                originals[id] = deletion
            }
        }
        appendMarks(imported)
        recovered?.optJSONArray("marks")?.let{a->for(i in 0 until a.length())marks.add(Mark(a.getJSONObject(i)))}
        ready=true
        if(recovered!=null){version=1; changed()}
        inkChanged()
    }

    private fun edit(action:()->Unit) {
        history.addLast(marks.toList())
        if(history.size>64)history.removeFirst()
        future.clear(); action(); version++;inkChanged();changed()
    }

    fun undo() {
        val previous=history.removeLastOrNull()?:return
        future.addLast(marks.toList());marks.clear();marks.addAll(previous);version++;inkChanged();changed()
    }
    fun redo() {
        val next=future.removeLastOrNull()?:return
        history.addLast(marks.toList());marks.clear();marks.addAll(next);version++;inkChanged();changed()
    }
    fun saved(revision:Long=version) { savedVersion=revision; changed() }

    private fun erase(x: Float,y: Float) {
        val (page,bounds)=paper.pageAt(x,y)?:return
        fun distance(ax:Float,ay:Float,bx:Float,by:Float):Float {
            val dx=bx-ax;val dy=by-ay
            val t=if(dx*dx+dy*dy==0f)0f else ((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)
            return hypot(x-(ax+t.coerceIn(0f,1f)*dx),y-(ay+t.coerceIn(0f,1f)*dy))
        }
        for(i in marks.lastIndex downTo 0){
            val d=marks[i].data
            if(d.getInt("page")!=page+1)continue
            val id=d.optString("id")
            if(!erasable(d))continue
            val points=d.getJSONArray("points")
            val radius=10*resources.displayMetrics.density+(d.getDouble("width")*bounds.width()/2).toFloat()
            fun px(j:Int)=bounds.left+points.getDouble(j).toFloat()*bounds.width()
            fun py(j:Int)=bounds.top+points.getDouble(j).toFloat()*bounds.height()
            val hit=if(points.length()==2)hypot(px(0)-x,py(1)-y)<radius else
                (2 until points.length() step 2).any{j->distance(px(j-2),py(j-1),px(j),py(j+1))<radius}
            if(hit){
                edit { if(id.isEmpty())marks.removeAt(i) else marks.removeAll{it.data.optString("id")==id} }
                return
            }
        }
    }

    private fun erasable(d: JSONObject): Boolean {
        val id=d.optString("id")
        return id.isEmpty() || id==d.optString("inkId") || id.matches(Regex("[0-9]+R([0-9]+)?"))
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
        val result=ArrayList<Mark>(marks.size)
        val detached=mutableSetOf<String>()
        var cut=false
        for(mark in marks){
            val d=mark.data
            val points=d.optJSONArray("points")
            if(mark.page!=page+1||!erasable(d)||d.has("quad")||points==null||points.length()<2){result.add(mark);continue}
            val n=points.length()/2
            val radius=partialRadius+(d.getDouble("width")*bounds.width()/2).toFloat()
            fun px(j:Int)=bounds.left+points.getDouble(2*j).toFloat()*bounds.width()
            fun py(j:Int)=bounds.top+points.getDouble(2*j+1).toFloat()*bounds.height()
            val keep=BooleanArray(n){j->hypot(px(j)-x,py(j)-y)>=radius}
            // A long segment can cross the eraser with both ends outside it.
            val breakBefore=BooleanArray(n){j->j>0&&keep[j]&&keep[j-1]&&distance(px(j-1),py(j-1),px(j),py(j))<radius}
            if(keep.all{it}&&breakBefore.none{it}){result.add(mark);continue}
            cut=true
            d.optString("id").takeIf{it.isNotEmpty()}?.let{detached.add(it)}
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
                    result.add(Mark(record(origin,piece),origin,piece))
                }else{
                    val copy=JSONObject(d.toString())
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
                    result.add(Mark(copy.put("points",subset)))
                }
            }
        }
        if(!cut)return
        // Other parts of a cut PDF annotation become new marks too, so the
        // original annotation is removed as a whole on save.
        val final=result.map{m->
            val id=m.data.optString("id")
            if(id.isNotEmpty()&&id in detached){
                val copy=JSONObject(m.data.toString());copy.remove("id");copy.remove("popupRef")
                Mark(copy,m.origin,m.stroke)
            }else m
        }
        // One undo step per pen gesture.
        if(!eraseGrouped){
            history.addLast(marks.toList());if(history.size>64)history.removeFirst()
            future.clear();eraseGrouped=true
        }
        marks.clear();marks.addAll(final);version++;inkChanged();changed()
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
            if (e.actionMasked == MotionEvent.ACTION_HOVER_EXIT || frozen || !ready) hideHover() else {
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

    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        if (frozen) return true
        boostRefreshRate()
        val index = e.actionIndex
        val action = e.actionMasked
        if (action == MotionEvent.ACTION_DOWN || action == MotionEvent.ACTION_POINTER_DOWN) {
            scroller.forceFinished(true)
            val type = e.getToolType(index)
            if (ready && pen < 0 && (type == MotionEvent.TOOL_TYPE_STYLUS || type == MotionEvent.TOOL_TYPE_ERASER)) {
                val x = e.getX(index)
                val y = e.getY(index)
                val (page,bounds) = paper.pageAt(x,y) ?: return true
                pen = e.getPointerId(index)
                lastPen = e.eventTime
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
                    if (e.pointerCount == 1) predictor.record(e)
                    val id = live.startStroke(e, pen, brush)
                    pending[id] = Origin(page,RectF(bounds))
                    activeStroke = id
                }
                return true
            }
        }
        if (pen >= 0) {
            lastPen = e.eventTime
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
            } else if (action == MotionEvent.ACTION_MOVE) {
                if (partial) {
                    // Batched samples matter here: fast strokes would otherwise skip ink.
                    for (h in 0 until e.historySize) erasePart(e.getHistoricalX(i,h),e.getHistoricalY(i,h))
                    erasePart(e.getX(i),e.getY(i))
                } else if (erasing) erase(e.getX(i),e.getY(i)) else {
                    val prediction = if (e.pointerCount == 1) {
                        predictor.record(e)
                        predictor.predict()
                    } else null
                    try { activeStroke?.let { live.addToStroke(e,pen,it,prediction) } }
                    finally { prediction?.recycle() }
                }
            } else if ((action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_POINTER_UP) && i == index) {
                if (!erasing) {
                    if (e.pointerCount == 1) predictor.record(e)
                    activeStroke?.let { live.finishStroke(e,pen,it) }
                }
                pen = -1
                activeStroke = null
            }
            return true
        }
        // Fingers navigate. Suppress palm motion while the tip is hovering or just lifted.
        if (e.eventTime-lastPen > 180 && pending.isEmpty()) {
            pinch.onTouchEvent(e)
            gestures.onTouchEvent(e)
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
    fun snapshot():JSONObject {
        val active=marks.map{it.data.optString("id")}.toSet()
        val deleted=JSONArray()
        originals.filterKeys{it !in active}.values.forEach{d->
            deleted.put(JSONObject().put("id",d.getString("id")).put("page",d.getInt("page")).put("popupRef",d.optString("popupRef")))
        }
        return JSONObject().put("marks",JSONArray(marks.filter{it.data.optString("id").isEmpty()}.map{it.data}))
            .put("deleted",deleted).put("version",version)
    }
    fun export():JSONArray = snapshot().getJSONArray("marks")
}
