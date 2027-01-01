package bd.com.rubaiyapharmacy.app

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.animation.ValueAnimator
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.ClipDrawable
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.LayerDrawable
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Message
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.animation.AccelerateDecelerateInterpolator
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.webkit.CookieManager
import android.webkit.DownloadListener
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var topProgressBar: ProgressBar
    private lateinit var splashOverlay: FrameLayout
    private lateinit var splashProgressBar: ProgressBar
    private lateinit var splashStatusText: TextView
    private lateinit var offlineContainer: LinearLayout
    private lateinit var networkBanner: TextView

    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var splashDismissed = false
    private var pageReadyForDismiss = false
    private var minSplashElapsed = false
    private var pageLoadedOnce = false
    private var pulseAnimators: MutableList<Animator> = mutableListOf()
    private var connectivityManager: ConnectivityManager? = null
    private var networkCallback: ConnectivityManager.NetworkCallback? = null

    private val allowedHost: String? by lazy {
        Uri.parse(BuildConfig.STORE_URL).host?.lowercase()
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val callback = fileUploadCallback ?: return@registerForActivityResult
        fileUploadCallback = null
        val uris = if (result.resultCode == RESULT_OK) {
            WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        } else {
            null
        }
        callback.onReceiveValue(uris)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        installSplashScreen()
        super.onCreate(savedInstanceState)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#F4F7F5"))
        }

        swipeRefresh = SwipeRefreshLayout(this).apply {
            setColorSchemeColors(Color.parseColor("#0B6E52"), Color.parseColor("#064030"))
            setOnChildScrollUpCallback { _, _ -> webView.scrollY > 0 }
            setOnRefreshListener {
                if (isNetworkAvailable()) {
                    offlineContainer.visibility = View.GONE
                    webView.visibility = View.VISIBLE
                    webView.reload()
                } else {
                    isRefreshing = false
                    showNetworkBanner(false)
                }
            }
        }

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#F4F7F5"))
            isVerticalScrollBarEnabled = false
            overScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                loadWithOverviewMode = true
                useWideViewPort = true
                setSupportMultipleWindows(true)
                javaScriptCanOpenWindowsAutomatically = true
                cacheMode = if (isNetworkAvailable()) {
                    WebSettings.LOAD_DEFAULT
                } else {
                    WebSettings.LOAD_CACHE_ELSE_NETWORK
                }
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                allowFileAccess = false
                allowContentAccess = true
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                // Do not inject flags that trigger external browser redirection
                userAgentString = "${userAgentString ?: ""} RubaiyaCustomerApp/1.4"
            }

            // Preserve cookies and login sessions strictly inside the APK
            val cookieManager = CookieManager.getInstance()
            cookieManager.setAcceptCookie(true)
            cookieManager.setAcceptThirdPartyCookies(this, true)

            setDownloadListener(DownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
                handleFileDownload(url, userAgent, contentDisposition, mimetype)
            })

            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    if (!splashDismissed) {
                        val visual = newProgress.coerceIn(12, 100)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                            splashProgressBar.setProgress(visual, true)
                        } else {
                            splashProgressBar.progress = visual
                        }
                        if (newProgress >= 95) {
                            splashStatusText.text = "প্রস্তুত হচ্ছে..."
                        }
                    }

                    if (newProgress in 1..99 && pageLoadedOnce) {
                        topProgressBar.visibility = View.VISIBLE
                        topProgressBar.progress = newProgress
                    } else {
                        topProgressBar.visibility = View.GONE
                    }

                    if (newProgress >= 90) {
                        pageReadyForDismiss = true
                        maybeDismissSplash()
                    }
                }

                // Keep ALL target="_blank" and window.open() web navigation inside the APK instead of Chrome
                override fun onCreateWindow(
                    view: WebView?,
                    isDialog: Boolean,
                    isUserGesture: Boolean,
                    resultMsg: Message?
                ): Boolean {
                    val tempWebView = WebView(this@MainActivity)
                    tempWebView.webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(
                            childView: WebView?,
                            request: WebResourceRequest?
                        ): Boolean {
                            val targetUri = request?.url ?: return true
                            val handledExternally = handleExternalIntentOnly(targetUri)
                            if (!handledExternally) {
                                view?.loadUrl(ensureCustomerModeUrl(targetUri).toString())
                            }
                            tempWebView.destroy()
                            return true
                        }
                    }
                    val transport = resultMsg?.obj as? WebView.WebViewTransport
                    transport?.webView = tempWebView
                    resultMsg?.sendToTarget()
                    return true
                }

                override fun onShowFileChooser(
                    webView: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean {
                    fileUploadCallback?.onReceiveValue(null)
                    fileUploadCallback = filePathCallback
                    return try {
                        val intent = fileChooserParams?.createIntent()
                            ?: Intent(Intent.ACTION_GET_CONTENT).apply {
                                addCategory(Intent.CATEGORY_OPENABLE)
                                type = "image/*"
                            }
                        fileChooserLauncher.launch(intent)
                        true
                    } catch (_: Exception) {
                        fileUploadCallback?.onReceiveValue(null)
                        fileUploadCallback = null
                        false
                    }
                }
            }

            webViewClient = object : WebViewClient() {
                // Keep ALL HTTP/HTTPS URLs and redirects strictly INSIDE the app WebView — never launch Chrome!
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    if (handleExternalIntentOnly(uri)) {
                        return true
                    }

                    val scheme = uri.scheme?.lowercase() ?: return false
                    if (scheme == "http" || scheme == "https") {
                        val normalized = ensureCustomerModeUrl(uri)
                        if (normalized != uri && request.isForMainFrame) {
                            view?.loadUrl(normalized.toString())
                            return true
                        }
                        // Return false so WebView loads the page right inside the APK
                        return false
                    }
                    return true
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    pageLoadedOnce = true
                    pageReadyForDismiss = true
                    swipeRefresh.isRefreshing = false
                    topProgressBar.visibility = View.GONE
                    CookieManager.getInstance().flush()
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                        splashProgressBar.setProgress(100, true)
                    } else {
                        splashProgressBar.progress = 100
                    }
                    splashStatusText.text = "স্বাগতম!"
                    maybeDismissSplash()
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    if (request?.isForMainFrame == true) {
                        swipeRefresh.isRefreshing = false
                        topProgressBar.visibility = View.GONE
                        pageReadyForDismiss = true
                        maybeDismissSplash()
                        webView.visibility = View.GONE
                        offlineContainer.visibility = View.VISIBLE
                    }
                }
            }
        }

        swipeRefresh.addView(
            webView,
            ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )

        topProgressBar = ProgressBar(
            this,
            null,
            android.R.attr.progressBarStyleHorizontal
        ).apply {
            max = 100
            visibility = View.GONE
            progressDrawable.setTint(Color.parseColor("#0B6E52"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                dp(3),
                Gravity.TOP
            )
        }

        networkBanner = TextView(this).apply {
            text = "ইন্টারনেট সংযোগ বিচ্ছিন্ন · Offline"
            textSize = 12f
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#9A5B00"))
            gravity = Gravity.CENTER
            setPadding(dp(12), dp(6), dp(12), dp(6))
            visibility = View.GONE
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP
            )
        }

        offlineContainer = buildOfflineView()
        splashOverlay = buildPremiumSplashOverlay()

        root.addView(
            swipeRefresh,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        root.addView(offlineContainer)
        root.addView(topProgressBar)
        root.addView(networkBanner)
        root.addView(splashOverlay)

        setContentView(root)
        startPremiumSplashAnimations()
        registerNetworkMonitor()

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            }
        )

        // Ensure users enjoy the full animated opening screen smoothly (~1.9s minimum)
        root.postDelayed({
            minSplashElapsed = true
            maybeDismissSplash()
        }, 1900L)

        // Safety timeout so slow mobile internet never locks the splash screen forever
        root.postDelayed({
            pageReadyForDismiss = true
            minSplashElapsed = true
            maybeDismissSplash()
        }, 5500L)

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
            pageReadyForDismiss = true
        } else if (isNetworkAvailable()) {
            webView.loadUrl(BuildConfig.STORE_URL)
        } else {
            webView.visibility = View.GONE
            offlineContainer.visibility = View.VISIBLE
            pageReadyForDismiss = true
        }
    }

    /**
     * ONLY launches external apps for genuine non-browser actions (call, SMS, email, WhatsApp/Facebook share).
     * Never redirects regular web pages or redirects to Google Chrome!
     */
    private fun handleExternalIntentOnly(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase() ?: return false
        if (scheme in listOf("tel", "sms", "mailto", "whatsapp")) {
            openExternal(uri)
            return true
        }
        val host = uri.host?.lowercase() ?: ""
        val path = uri.path?.lowercase() ?: ""
        val isDirectShareLink =
            host == "wa.me" ||
                host == "api.whatsapp.com" ||
                ((host == "www.facebook.com" || host == "facebook.com") && path.contains("sharer"))
        if (isDirectShareLink) {
            openExternal(uri)
            return true
        }
        return false
    }

    private fun ensureCustomerModeUrl(uri: Uri): Uri {
        val host = uri.host?.lowercase() ?: return uri
        if (allowedHost != null && host == allowedHost && !uri.toString().contains("app=customer")) {
            return uri.buildUpon().appendQueryParameter("app", "customer").build()
        }
        return uri
    }

    private fun handleFileDownload(
        url: String,
        userAgent: String,
        contentDisposition: String,
        mimetype: String
    ) {
        try {
            val request = DownloadManager.Request(Uri.parse(url)).apply {
                setMimeType(mimetype)
                addRequestHeader("User-Agent", userAgent)
                addRequestHeader("Cookie", CookieManager.getInstance().getCookie(url) ?: "")
                val fileName = URLUtil.guessFileName(url, contentDisposition, mimetype)
                setTitle(fileName)
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName)
            }
            val dm = getSystemService(Context.DOWNLOAD_SERVICE) as DownloadManager
            dm.enqueue(request)
            Toast.makeText(this, "ডাউনলোড শুরু হয়েছে / Downloading...", Toast.LENGTH_SHORT).show()
        } catch (_: Exception) {
            Toast.makeText(this, "ডাউনলোড সম্পন্ন করা যায়নি", Toast.LENGTH_SHORT).show()
        }
    }

    private fun buildPremiumSplashOverlay(): FrameLayout {
        val bgGradient = GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            intArrayOf(
                Color.parseColor("#042B20"),
                Color.parseColor("#0B6E52"),
                Color.parseColor("#064030")
            )
        )

        return FrameLayout(this).apply {
            background = bgGradient
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )

            // Decorative expanding radial glow circles
            val outerGlow = View(this@MainActivity).apply {
                tag = "splash_glow_outer"
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setColor(Color.parseColor("#18FFFFFF"))
                }
                layoutParams = FrameLayout.LayoutParams(dp(300), dp(300), Gravity.CENTER).apply {
                    bottomMargin = dp(48)
                }
                alpha = 0f
            }
            addView(outerGlow)

            val centerColumn = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_HORIZONTAL
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.CENTER
                )
                setPadding(dp(32), 0, dp(32), dp(24))
            }

            // Shield + Ripple Rings Frame
            val logoStage = FrameLayout(this@MainActivity).apply {
                layoutParams = LinearLayout.LayoutParams(dp(180), dp(180)).apply {
                    bottomMargin = dp(12)
                }
            }

            val ring1 = View(this@MainActivity).apply {
                tag = "splash_ring_1"
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setStroke(dp(2), Color.parseColor("#669DE0C6"))
                }
                layoutParams = FrameLayout.LayoutParams(dp(116), dp(116), Gravity.CENTER)
                alpha = 0f
            }
            val ring2 = View(this@MainActivity).apply {
                tag = "splash_ring_2"
                background = GradientDrawable().apply {
                    shape = GradientDrawable.OVAL
                    setStroke(dp(2), Color.parseColor("#44FFFFFF"))
                }
                layoutParams = FrameLayout.LayoutParams(dp(116), dp(116), Gravity.CENTER)
                alpha = 0f
            }
            logoStage.addView(ring1)
            logoStage.addView(ring2)

            val logoCard = FrameLayout(this@MainActivity).apply {
                tag = "splash_logo"
                elevation = dp(10).toFloat()
                background = GradientDrawable(
                    GradientDrawable.Orientation.TL_BR,
                    intArrayOf(
                        Color.parseColor("#14926D"),
                        Color.parseColor("#0B6E52")
                    )
                ).apply {
                    cornerRadius = dp(28).toFloat()
                    setStroke(dp(2), Color.parseColor("#88FFFFFF"))
                }
                layoutParams = FrameLayout.LayoutParams(dp(106), dp(106), Gravity.CENTER)
                alpha = 0f
            }
            logoCard.addView(
                ImageView(this@MainActivity).apply {
                    setImageResource(R.drawable.ic_launcher_foreground)
                    scaleType = ImageView.ScaleType.FIT_CENTER
                    layoutParams = FrameLayout.LayoutParams(dp(78), dp(78), Gravity.CENTER)
                }
            )
            logoStage.addView(logoCard)
            centerColumn.addView(logoStage)

            // Bengali brand title
            centerColumn.addView(
                TextView(this@MainActivity).apply {
                    tag = "splash_title_bn"
                    text = "রুবিয়া ফার্মেসি"
                    textSize = 28f
                    typeface = Typeface.DEFAULT_BOLD
                    setTextColor(Color.WHITE)
                    gravity = Gravity.CENTER
                    alpha = 0f
                    translationY = dp(24).toFloat()
                }
            )

            // English wordmark
            centerColumn.addView(
                TextView(this@MainActivity).apply {
                    tag = "splash_title_en"
                    text = getString(R.string.app_name)
                    textSize = 15f
                    typeface = Typeface.DEFAULT_BOLD
                    letterSpacing = 0.16f
                    setTextColor(Color.parseColor("#D9F4E9"))
                    gravity = Gravity.CENTER
                    setPadding(0, dp(4), 0, 0)
                    alpha = 0f
                    translationY = dp(20).toFloat()
                }
            )

            // Tagline
            centerColumn.addView(
                TextView(this@MainActivity).apply {
                    tag = "splash_tagline"
                    text = getString(R.string.app_tagline)
                    textSize = 13f
                    setTextColor(Color.parseColor("#B5E2D1"))
                    gravity = Gravity.CENTER
                    setPadding(0, dp(10), 0, dp(32))
                    alpha = 0f
                    translationY = dp(18).toFloat()
                }
            )

            // Rounded modern progress track
            val trackBg = GradientDrawable().apply {
                cornerRadius = dp(6).toFloat()
                setColor(Color.parseColor("#33FFFFFF"))
            }
            val progressFill = GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,
                intArrayOf(
                    Color.parseColor("#9DE0C6"),
                    Color.WHITE
                )
            ).apply {
                cornerRadius = dp(6).toFloat()
            }
            val layerDrawable = LayerDrawable(
                arrayOf(
                    trackBg,
                    ClipDrawable(progressFill, Gravity.START, ClipDrawable.HORIZONTAL)
                )
            ).apply {
                setId(0, android.R.id.background)
                setId(1, android.R.id.progress)
            }

            splashProgressBar = ProgressBar(
                this@MainActivity,
                null,
                android.R.attr.progressBarStyleHorizontal
            ).apply {
                tag = "splash_progress"
                max = 100
                progress = 15
                progressDrawable = layerDrawable
                layoutParams = LinearLayout.LayoutParams(dp(200), dp(6))
                alpha = 0f
            }
            centerColumn.addView(splashProgressBar)

            splashStatusText = TextView(this@MainActivity).apply {
                tag = "splash_status"
                text = "দোকান লোড হচ্ছে..."
                textSize = 12f
                setTextColor(Color.parseColor("#C7E8DC"))
                gravity = Gravity.CENTER
                setPadding(0, dp(10), 0, 0)
                alpha = 0f
            }
            centerColumn.addView(splashStatusText)

            addView(centerColumn)

            // Subtle footer caption
            addView(
                TextView(this@MainActivity).apply {
                    tag = "splash_footer"
                    text = "Genuine Medicines · Safe Delivery"
                    textSize = 11f
                    letterSpacing = 0.08f
                    setTextColor(Color.parseColor("#99D9F4E9"))
                    gravity = Gravity.CENTER
                    setPadding(0, 0, 0, dp(28))
                    layoutParams = FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.WRAP_CONTENT,
                        Gravity.BOTTOM
                    )
                    alpha = 0f
                }
            )
        }
    }

    private fun startPremiumSplashAnimations() {
        val logo = splashOverlay.findViewWithTag<View>("splash_logo")
        val ring1 = splashOverlay.findViewWithTag<View>("splash_ring_1")
        val ring2 = splashOverlay.findViewWithTag<View>("splash_ring_2")
        val glow = splashOverlay.findViewWithTag<View>("splash_glow_outer")
        val titleBn = splashOverlay.findViewWithTag<View>("splash_title_bn")
        val titleEn = splashOverlay.findViewWithTag<View>("splash_title_en")
        val tagline = splashOverlay.findViewWithTag<View>("splash_tagline")
        val progress = splashOverlay.findViewWithTag<View>("splash_progress")
        val status = splashOverlay.findViewWithTag<View>("splash_status")
        val footer = splashOverlay.findViewWithTag<View>("splash_footer")

        // 1. Logo bouncy overshoot entrance
        if (logo != null) {
            logo.scaleX = 0.35f
            logo.scaleY = 0.35f
            logo.translationY = dp(32).toFloat()
            AnimatorSet().apply {
                playTogether(
                    ObjectAnimator.ofFloat(logo, View.SCALE_X, 0.35f, 1.0f),
                    ObjectAnimator.ofFloat(logo, View.SCALE_Y, 0.35f, 1.0f),
                    ObjectAnimator.ofFloat(logo, View.TRANSLATION_Y, dp(32).toFloat(), 0f),
                    ObjectAnimator.ofFloat(logo, View.ALPHA, 0f, 1f)
                )
                duration = 680L
                interpolator = OvershootInterpolator(1.35f)
                start()
            }

            // Gentle floating breath loop after entrance
            val floatAnim = ObjectAnimator.ofFloat(logo, View.TRANSLATION_Y, 0f, -dp(5).toFloat(), 0f).apply {
                duration = 2000L
                startDelay = 700L
                repeatCount = ValueAnimator.INFINITE
                interpolator = AccelerateDecelerateInterpolator()
            }
            floatAnim.start()
            pulseAnimators.add(floatAnim)
        }

        // 2. Ambient outer glow breathing
        if (glow != null) {
            val glowAlpha = ObjectAnimator.ofFloat(glow, View.ALPHA, 0f, 0.55f, 0.25f).apply {
                duration = 1900L
                repeatCount = ValueAnimator.INFINITE
                repeatMode = ValueAnimator.REVERSE
                interpolator = AccelerateDecelerateInterpolator()
            }
            val glowScaleX = ObjectAnimator.ofFloat(glow, View.SCALE_X, 0.85f, 1.15f).apply {
                duration = 1900L
                repeatCount = ValueAnimator.INFINITE
                repeatMode = ValueAnimator.REVERSE
            }
            val glowScaleY = ObjectAnimator.ofFloat(glow, View.SCALE_Y, 0.85f, 1.15f).apply {
                duration = 1900L
                repeatCount = ValueAnimator.INFINITE
                repeatMode = ValueAnimator.REVERSE
            }
            AnimatorSet().apply {
                playTogether(glowAlpha, glowScaleX, glowScaleY)
                start()
                pulseAnimators.add(this)
            }
        }

        // 3. Expanding concentric ripple rings
        listOfNotNull(ring1 to 220L, ring2 to 760L).forEach { (ring, delay) ->
            val sx = ObjectAnimator.ofFloat(ring, View.SCALE_X, 0.82f, 1.72f).apply {
                duration = 1550L
                startDelay = delay
                repeatCount = ValueAnimator.INFINITE
                interpolator = DecelerateInterpolator()
            }
            val sy = ObjectAnimator.ofFloat(ring, View.SCALE_Y, 0.82f, 1.72f).apply {
                duration = 1550L
                startDelay = delay
                repeatCount = ValueAnimator.INFINITE
                interpolator = DecelerateInterpolator()
            }
            val a = ObjectAnimator.ofFloat(ring, View.ALPHA, 0.65f, 0f).apply {
                duration = 1550L
                startDelay = delay
                repeatCount = ValueAnimator.INFINITE
                interpolator = DecelerateInterpolator()
            }
            AnimatorSet().apply {
                playTogether(sx, sy, a)
                start()
                pulseAnimators.add(this)
            }
        }

        // 4. Staggered wordmark, tagline, progress, and footer slide-ups
        val slideItems = listOf(
            titleBn to 260L,
            titleEn to 400L,
            tagline to 540L,
            progress to 680L,
            status to 760L,
            footer to 840L
        )
        slideItems.forEach { (view, delay) ->
            if (view != null) {
                view.animate()
                    .alpha(1f)
                    .translationY(0f)
                    .setDuration(520L)
                    .setStartDelay(delay)
                    .setInterpolator(DecelerateInterpolator())
                    .start()
            }
        }
    }

    private fun maybeDismissSplash() {
        if (splashDismissed || !pageReadyForDismiss || !minSplashElapsed) return
        splashDismissed = true
        pulseAnimators.forEach { it.cancel() }
        pulseAnimators.clear()

        splashOverlay.animate()
            .alpha(0f)
            .scaleX(1.06f)
            .scaleY(1.06f)
            .setDuration(420L)
            .setInterpolator(DecelerateInterpolator())
            .setListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) {
                    splashOverlay.visibility = View.GONE
                }
            })
            .start()
    }

    private fun buildOfflineView(): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            visibility = View.GONE
            setPadding(dp(28), dp(28), dp(28), dp(28))
            setBackgroundColor(Color.parseColor("#F4F7F5"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )

            addView(
                TextView(this@MainActivity).apply {
                    text = getString(R.string.offline_title)
                    textSize = 20f
                    typeface = Typeface.DEFAULT_BOLD
                    setTextColor(Color.parseColor("#064030"))
                    gravity = Gravity.CENTER
                }
            )

            addView(
                TextView(this@MainActivity).apply {
                    text = getString(R.string.offline_message)
                    textSize = 14f
                    setTextColor(Color.parseColor("#4C635A"))
                    gravity = Gravity.CENTER
                    setPadding(0, dp(10), 0, dp(22))
                }
            )

            addView(
                Button(this@MainActivity).apply {
                    text = getString(R.string.retry_button)
                    setTextColor(Color.WHITE)
                    background = GradientDrawable().apply {
                        cornerRadius = dp(10).toFloat()
                        setColor(Color.parseColor("#0B6E52"))
                    }
                    setPadding(dp(24), dp(12), dp(24), dp(12))
                    setOnClickListener {
                        if (isNetworkAvailable()) {
                            offlineContainer.visibility = View.GONE
                            webView.visibility = View.VISIBLE
                            webView.loadUrl(BuildConfig.STORE_URL)
                        } else {
                            Toast.makeText(
                                this@MainActivity,
                                "ইন্টারনেট সংযোগ এখনো নেই / Still offline",
                                Toast.LENGTH_SHORT
                            ).show()
                        }
                    }
                }
            )
        }
    }

    private fun registerNetworkMonitor() {
        connectivityManager = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val cm = connectivityManager ?: return
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                runOnUiThread {
                    if (::webView.isInitialized) {
                        webView.settings.cacheMode = WebSettings.LOAD_DEFAULT
                    }
                    showNetworkBanner(true)
                    if (offlineContainer.visibility == View.VISIBLE) {
                        offlineContainer.visibility = View.GONE
                        webView.visibility = View.VISIBLE
                        webView.loadUrl(BuildConfig.STORE_URL)
                    }
                }
            }

            override fun onLost(network: Network) {
                runOnUiThread {
                    if (::webView.isInitialized) {
                        webView.settings.cacheMode = WebSettings.LOAD_CACHE_ELSE_NETWORK
                    }
                    showNetworkBanner(false)
                }
            }
        }
        networkCallback = callback
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                cm.registerDefaultNetworkCallback(callback)
            }
        } catch (_: Exception) {
            // Safe fallback
        }
    }

    private fun showNetworkBanner(online: Boolean) {
        networkBanner.visibility = if (online) View.GONE else View.VISIBLE
    }

    private fun isNetworkAvailable(): Boolean {
        val cm = getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return true
        val active = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(active) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun openExternal(uri: Uri) {
        try {
            startActivity(Intent(Intent.ACTION_VIEW, uri))
        } catch (_: Exception) {
            // Ignore when no target app is installed
        }
    }

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }

    override fun onPause() {
        super.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        pulseAnimators.forEach { it.cancel() }
        pulseAnimators.clear()
        networkCallback?.let { cb ->
            try {
                connectivityManager?.unregisterNetworkCallback(cb)
            } catch (_: Exception) {
                // Ignore
            }
        }
        fileUploadCallback?.onReceiveValue(null)
        fileUploadCallback = null
        webView.destroy()
        super.onDestroy()
    }
}
