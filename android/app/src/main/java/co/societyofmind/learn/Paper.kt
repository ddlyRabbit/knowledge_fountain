package co.societyofmind.learn

import android.content.Context
import android.graphics.*
import android.graphics.pdf.PdfRenderer
import android.graphics.pdf.RenderParams
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.LruCache
import android.view.View
import java.util.concurrent.Executors
import kotlin.math.*

/** One renderer thread. Stale work is skipped before allocation on every pan or pinch. */
internal class Paper(context: Context, private val pdf: PdfRenderer, val key: String, start: Int,
                     private val report: (Int, Int, List<Int>) -> Unit) : View(context) {
    private val prefs = context.getSharedPreferences("positions", Context.MODE_PRIVATE)
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())
    private val paint = Paint(Paint.FILTER_BITMAP_FLAG)
    private val count = pdf.pageCount
    val pageCount get() = count
    private val sizes = mutableMapOf<Int, Point>()
    private val failed = mutableSetOf<Int>()
    private val sizing = mutableSetOf<Int>()
    private val gap = 10 * resources.displayMetrics.density
    private val tileSize = 768
    private data class Tile(val page: Int, val pixels: Int, val x: Int, val y: Int)
    private val tiles = object : LruCache<Tile, Bitmap>(
        min(64L * 1024 * 1024, Runtime.getRuntime().maxMemory()/6).toInt()) {
        // GPU bitmaps report their size inconsistently, so count four bytes a pixel.
        override fun sizeOf(key: Tile, value: Bitmap) = value.width * value.height * 4
    }
    private val pending = mutableSetOf<Tile>()
    @Volatile private var wanted: Set<Tile> = emptySet()
    @Volatile private var closed = false
    var ink: ((Canvas, Int, RectF) -> Unit)? = null
    private var index = (if (start > 0) start - 1 else prefs.getInt("$key.page", 0)).coerceIn(0, count-1)
    var continuous = prefs.getBoolean("pdf.continuous", true)
        private set
    var horizontalLocked = false
    private var zoom = prefs.getFloat("$key.zoom", 1f).coerceIn(1f, 6f)
    private var left = prefs.getFloat("$key.left", 0f)
    private var offset = if (start > 0) 0f else prefs.getFloat("$key.offset", 0f)
    private val span get() = max(width * zoom, 1f)
    private fun ratio(page: Int) = sizes[page]?.let { it.y.toFloat() / it.x } ?: 1.414f
    private var lastReport = -1
    private var lastVisible = emptyList<Int>()
    private val persistSoon = Runnable { if (!closed) persist() }

    fun persist() {
        prefs.edit().putInt("$key.page", index).putFloat("$key.offset", offset)
            .putFloat("$key.zoom", zoom).putFloat("$key.left", left).apply()
    }

    fun close() {
        if (closed) return
        main.removeCallbacks(persistSoon)
        persist()
        closed = true
        wanted = emptySet()
        worker.execute { pdf.close() }
        worker.shutdown()
        tiles.evictAll()
    }

    private fun readingPage() = pageAt(width/2f, height/4f)?.first ?: index

    fun setContinuousMode(enabled: Boolean) {
        if (continuous == enabled) return
        val current = readingPage()
        continuous = enabled
        prefs.edit().putBoolean("pdf.continuous", enabled).apply()
        if (current != index) offset = 0f
        index = current
        pan(0f, 0f)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        pan(0f, 0f)
    }

    fun turnPage(delta: Int) {
        if (!continuous && index + delta in 0 until count) jump(index + delta + 1)
    }

    fun jump(number: Int) {
        index = (number-1).coerceIn(0, count-1)
        offset = 0f
        if (!horizontalLocked) left = 0f
        pan(0f, 0f)
    }

    fun scaleBy(factor: Float, x: Float, y: Float) {
        val old = span
        zoom = (zoom * factor).coerceIn(1f, 6f)
        // Keep the same reading column centred while zooming with the lock on.
        left += (if (horizontalLocked) width/2f else x) * (1f/old - 1f/span)
        pan(0f, y * (span / old - 1f))
    }

    fun pan(dx: Float, dy: Float) {
        left = (left + (if (horizontalLocked) 0f else dx/span)).coerceIn(0f, 1f - 1f/zoom)
        offset += dy/span
        while (continuous && index > 0 && offset < 0f) {
            index--
            offset += ratio(index) + gap/span
        }
        while (continuous && index < count-1 && offset >= ratio(index) + gap/span) {
            offset -= ratio(index) + gap/span
            index++
        }
        offset = offset.coerceIn(0f, if (!continuous || index == count-1) max(0f, ratio(index)-height/span) else ratio(index)+gap/span)
        invalidate()
        main.removeCallbacks(persistSoon)
        if (!closed) main.postDelayed(persistSoon, 500)
    }

    private fun visible(block: (Int, RectF) -> Unit) {
        var top = -offset * span
        var page = index
        while (page < count && top < height) {
            val bottom = top + ratio(page)*span
            if (bottom > 0) block(page, RectF(-left*span, top, (1-left)*span, bottom))
            if (!continuous) break
            top = bottom + gap
            page++
        }
    }

    fun measuredAspect(number:Int):Float = sizes[number-1]?.let{it.y.toFloat()/it.x} ?: error("Wait for the page to load")

    fun pageAt(x: Float, y: Float): Pair<Int, RectF>? {
        var result: Pair<Int, RectF>? = null
        visible { page, bounds -> if (page in sizes && bounds.contains(x,y)) result = page to bounds }
        return result
    }

    private fun measurePage(page: Int) {
        if (page in sizes || page in failed || !sizing.add(page)) return
        worker.execute {
            if (closed) return@execute
            val size = runCatching { pdf.openPage(page).use { Point(it.width, it.height) } }.getOrNull()
            main.post {
                sizing.remove(page)
                if (size != null && size.x > 0 && size.y > 0) sizes[page] = size else failed.add(page)
                pan(0f,0f)
            }
        }
    }

    private fun request(tile: Tile, size: Point) {
        if (!pending.add(tile)) return
        worker.execute {
            val bitmap = if (!closed && tile in wanted) runCatching {
                pdf.openPage(tile.page).use { page ->
                    val scale = tile.pixels.toFloat()/size.x
                    val matrix = Matrix().apply {
                        setScale(scale, scale)
                        postTranslate(-tile.x.toFloat(), -tile.y.toFloat())
                    }
                    val w = min(tileSize, tile.pixels - tile.x)
                    val h = min(tileSize, ceil(size.y*scale).toInt() - tile.y)
                    Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888).apply {
                        eraseColor(Color.WHITE)
                        // Ink and Highlight are drawn as editable overlays; do not also
                        // bake them into cached tiles. Keep other supported annotation
                        // types visible on the newer Android renderer.
                        if (Build.VERSION.SDK_INT >= 35) {
                            // Stamp and free-text flags require Android 36.1; the
                            // current compileSdk only targets 36.
                            val flags = RenderParams.FLAG_RENDER_TEXT_ANNOTATIONS
                            val params = RenderParams.Builder(RenderParams.RENDER_MODE_FOR_DISPLAY)
                                .setRenderFlags(flags).build()
                            page.render(this, null, matrix, params)
                        } else {
                            page.render(this, null, matrix, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                        }
                    }.let { rendered ->
                        // Upload once here, off the UI thread, so a new tile never
                        // stalls the first frame that draws it.
                        rendered.copy(Bitmap.Config.HARDWARE, false)?.also { rendered.recycle() } ?: rendered
                    }
                }
            }.onFailure { main.post { failed.add(tile.page) } }.getOrNull() else null
            main.post {
                pending.remove(tile)
                if (!closed && bitmap != null) tiles.put(tile, bitmap)
                if (!closed) postInvalidateOnAnimation()
            }
        }
    }

    override fun onDraw(canvas: Canvas) {
        if (closed || width == 0) return
        canvas.drawColor(0xffcdd2df.toInt())
        val requests = linkedSetOf<Tile>()
        val pageNumber = readingPage() + 1
        val percent = (zoom*100).roundToInt()
        val visiblePages = buildList { visible { page, _ -> add(page+1) } }
        if (lastReport != pageNumber*1000+percent || visiblePages != lastVisible) {
            lastReport = pageNumber*1000+percent
            lastVisible = visiblePages
            report(pageNumber, percent, visiblePages)
        }
        visible { page, bounds ->
            paint.color = Color.WHITE
            canvas.drawRect(bounds, paint)
            val size = sizes[page]
            if (page in failed) {
                paint.color = Color.DKGRAY
                paint.textSize = 17 * resources.displayMetrics.density
                canvas.drawText("Unable to render page " + (page+1), 32f, max(64f,bounds.top+64f), paint)
            } else if (size == null) measurePage(page)
            else {
                canvas.save()
                canvas.clipRect(bounds)
                // A low-resolution page stays visible while sharper tiles are rendered.
                fun level(pixels: Int) {
                    val factor = span/pixels
                    val x0 = floor(-bounds.left/factor/tileSize).toInt().coerceAtLeast(0)*tileSize
                    val y0 = floor(-bounds.top/factor/tileSize).toInt().coerceAtLeast(0)*tileSize
                    val x1 = min(pixels, ceil((width-bounds.left)/factor).toInt())
                    val y1 = min(ceil(size.y*(pixels.toFloat()/size.x)).toInt(), ceil((height-bounds.top)/factor).toInt())
                    for (y in y0 until y1 step tileSize) for (x in x0 until x1 step tileSize) {
                        val tile = Tile(page,pixels,x,y)
                        val cached = tiles.get(tile)
                        // Software canvases (tests, screenshots) cannot draw GPU bitmaps.
                        val bitmap = if (cached != null && !canvas.isHardwareAccelerated &&
                            cached.config == Bitmap.Config.HARDWARE) cached.copy(Bitmap.Config.ARGB_8888, false) else cached
                        if (bitmap == null) requests.add(tile)
                        else {
                            val l = bounds.left+x*factor
                            val t = bounds.top+y*factor
                            canvas.drawBitmap(bitmap,null, RectF(l,t,l+bitmap.width*factor,t+bitmap.height*factor),paint)
                            if (bitmap !== cached) bitmap.recycle()
                        }
                    }
                }
                level(480)
                level(ceil(span/256f).toInt()*256)
                ink?.invoke(canvas,page,bounds)
                canvas.restore()
            }
        }
        // Once the visible pages are sharp, prepare the low-resolution pass of the
        // pages just above and below so they appear immediately when scrolled to.
        if (requests.isEmpty() && pending.isEmpty()) {
            var first = -1; var last = -1
            visible { page, _ -> if (first < 0) first = page; last = page }
            for (page in listOf(last + 1, first - 1)) {
                if (first < 0 || page !in 0 until count || page in failed) continue
                val size = sizes[page]
                if (size == null) { measurePage(page); continue }
                val height = ceil(size.y * (480f / size.x)).toInt()
                for (y in 0 until height step tileSize) for (x in 0 until 480 step tileSize) {
                    val tile = Tile(page, 480, x, y)
                    if (tiles.get(tile) == null) requests.add(tile)
                }
            }
        }
        wanted = requests
        requests.forEach { request(it, sizes.getValue(it.page)) }
    }
}
