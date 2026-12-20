package co.societyofmind.learn

import android.content.Context
import android.graphics.*
import android.graphics.pdf.PdfRenderer
import android.view.*
import android.widget.FrameLayout
import android.widget.OverScroller
import androidx.ink.authoring.*
import androidx.ink.brush.Brush
import androidx.ink.brush.StockBrushes
import androidx.ink.rendering.android.canvas.CanvasStrokeRenderer
import androidx.ink.strokes.Stroke
import androidx.input.motionprediction.MotionEventPredictor
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.*

internal class Reader(context: Context, pdf: PdfRenderer, key: String, start: Int,
                      report: (Int, Int) -> Unit, private val changed: () -> Unit) : FrameLayout(context) {
    val paper = Paper(context, pdf, key, start, report)
    private val live = InProgressStrokesView(context)
    private val painter = CanvasStrokeRenderer.create()
    private val predictor by lazy { MotionEventPredictor.newInstance(live) }
    private data class Origin(val page: Int, val frame: RectF)
    private data class Mark(val data: JSONObject, val origin: Origin? = null, val stroke: Stroke? = null)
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
        val transform = Matrix()
        paper.ink = { canvas, page, bounds ->
            for (mark in marks) if (mark.data.getInt("page")==page+1) {
                val origin=mark.origin; val stroke=mark.stroke
                if(origin!=null && stroke!=null) {
                    transform.setRectToRect(origin.frame,bounds,Matrix.ScaleToFit.FILL)
                    canvas.save(); canvas.concat(transform); painter.draw(canvas,stroke,transform); canvas.restore()
                } else drawStored(canvas,bounds,mark.data)
            }
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        live.eagerInit()
    }

    override fun onDetachedFromWindow() {
        activeStroke?.let { live.cancelStroke(it); pending.remove(it) }
        activeStroke = null
        pen = -1
        scroller.forceFinished(true)
        super.onDetachedFromWindow()
    }

    fun configure(mode: String, rgb: String, size: Float) {
        tool = mode
        color = Color.parseColor(rgb)
        thickness = size.coerceIn(.5f,6f)
    }

    private fun drawStored(canvas:Canvas,bounds:RectF,d:JSONObject) {
        val rgb=d.getJSONArray("color")
        val marker=d.optString("kind")=="Highlight"
        val alpha=(d.optDouble("opacity",1.0)*255).toInt().coerceIn(0,255)
        val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color=Color.argb(if(marker) min(alpha,95) else alpha,rgb.getInt(0),rgb.getInt(1),rgb.getInt(2))
            strokeCap=Paint.Cap.ROUND; strokeJoin=Paint.Join.ROUND
            strokeWidth=(d.getDouble("width")*bounds.width()).toFloat().coerceAtLeast(.5f)
            style=Paint.Style.STROKE
        }
        val quad=d.optJSONArray("quad")
        val points=quad?:d.getJSONArray("points")
        if(points.length()<2)return
        fun x(i:Int)=bounds.left+points.getDouble(i).toFloat()*bounds.width()
        fun y(i:Int)=bounds.top+points.getDouble(i).toFloat()*bounds.height()
        if(points.length()==2){canvas.drawPoint(x(0),y(1),paint);return}
        val path=Path().apply {
            moveTo(x(0),y(1))
            for(i in 2 until points.length() step 2)lineTo(x(i),y(i+1))
            if(quad!=null)close()
        }
        if(quad!=null)paint.style=Paint.Style.FILL
        canvas.drawPath(path,paint)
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
        paper.invalidate()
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
        paper.invalidate()
    }

    private fun edit(action:()->Unit) {
        history.addLast(marks.toList())
        if(history.size>64)history.removeFirst()
        future.clear(); action(); version++;paper.invalidate();changed()
    }

    fun undo() {
        val previous=history.removeLastOrNull()?:return
        future.addLast(marks.toList());marks.clear();marks.addAll(previous);version++;paper.invalidate();changed()
    }
    fun redo() {
        val next=future.removeLastOrNull()?:return
        history.addLast(marks.toList());marks.clear();marks.addAll(next);version++;paper.invalidate();changed()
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
            if(id.isNotEmpty()&&!id.matches(Regex("[0-9]+R([0-9]+)?")))continue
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

    override fun dispatchHoverEvent(e: MotionEvent): Boolean {
        if (e.getToolType(0) == MotionEvent.TOOL_TYPE_STYLUS) lastPen = e.eventTime
        return super.dispatchHoverEvent(e)
    }

    override fun dispatchTouchEvent(e: MotionEvent): Boolean {
        if (frozen) return true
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
                erasing = type == MotionEvent.TOOL_TYPE_ERASER || tool == "erase" ||
                    e.buttonState and MotionEvent.BUTTON_STYLUS_PRIMARY != 0
                requestUnbufferedDispatch(e)
                if (erasing) erase(x,y) else {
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
                if (erasing) erase(e.getX(i),e.getY(i)) else {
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
    private fun record(origin:Origin,stroke:Stroke):JSONObject {
        val frame=origin.frame;val points=JSONArray()
        for(i in 0 until stroke.inputs.size){
            val p=stroke.inputs[i]
            points.put(((p.x-frame.left)/frame.width()).coerceIn(0f,1f).toDouble())
            points.put(((p.y-frame.top)/frame.height()).coerceIn(0f,1f).toDouble())
        }
        val rgb=stroke.brush.colorIntArgb
        return JSONObject().put("page",origin.page+1).put("points",points)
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
