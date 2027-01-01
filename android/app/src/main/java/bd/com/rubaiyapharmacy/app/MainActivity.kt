package bd.com.rubaiyapharmacy.app

import android.animation.AnimatorSet
import android.animation.ObjectAnimator
import android.annotation.SuppressLint
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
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
import android.view.animation.DecelerateInterpolator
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
    private lateinit var progressBar: ProgressBar
    private lateinit var splashOverlay: FrameLayout
    private lateinit var offlineContainer: LinearLayout
    private lateinit var networkBanner: TextView
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    private var splashDismissed = false
    private var pageLoadedOnce = false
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
            setBackgroundColor(Color.parseColor("#F7F9F8"))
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
            setBackgroundColor(Color.parseColor("#F7F9F8"))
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
                cacheMode = WebSettings.LOAD_DEFAULT
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                allowFileAccess = false
                allowContentAccess = true
                setSupportZoom(false)
                builtInZoomControls = false
                displayZoomControls = false
                userAgentString = "${userAgentString ?: ""} RubaiyaCustomerApp/1.2"
            }

            // Preserve cookies & authentication sessions inside the app
            val cookieManager = CookieManager.getInstance()
            cookieManager.setAcceptCookie(true)
            cookieManager.setAcceptThirdPartyCookies(this, true)

            // Support file/PDF receipt downloads natively
            setDownloadListener(DownloadListener { url, userAgent, contentDisposition, mimetype, _ ->
                handleFileDownload(url, userAgent, contentDisposition, mimetype)
            })

            webChromeClient = object : WebChromeClient() {
                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    if (newProgress in 1..99 && pageLoadedOnce) {
                        progressBar.visibility = View.VISIBLE
                        progressBar.progress = newProgress
                    } else {
                        progressBar.visibility = View.GONE
                    }
                    if (newProgress >= 85 && !splashDismissed) {
                        dismissSplash()
                    }
                }

                // Keep target="_blank" and window.open internal links inside the app instead of launching Chrome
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
                            handleNavigation(targetUri)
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
                override fun shouldOverrideUrlLoading(
                    view: WebView?,
                    request: WebResourceRequest?
                ): Boolean {
                    val uri = request?.url ?: return false
                    return handleNavigation(uri)
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    pageLoadedOnce = true
                    swipeRefresh.isRefreshing = false
                    progressBar.visibility = View.GONE
                    CookieManager.getInstance().flush()
                    dismissSplash()
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    if (request?.isForMainFrame == true) {
                        swipeRefresh.isRefreshing = false
                        progressBar.visibility = View.GONE
                        dismissSplash()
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

        progressBar = ProgressBar(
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
        splashOverlay = buildSplashOverlay()

        root.addView(
            swipeRefresh,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        root.addView(offlineContainer)
        root.addView(progressBar)
        root.addView(networkBanner)
        root.addView(splashOverlay)

        setContentView(root)
        animateSplashLogo()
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

        // Safety timeout so splash never hangs on slow mobile data
        root.postDelayed({ dismissSplash() }, 4500L)

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
            dismissSplash()
        } else if (isNetworkAvailable()) {
            webView.loadUrl(BuildConfig.STORE_URL)
        } else {
            webView.visibility = View.GONE
            offlineContainer.visibility = View.VISIBLE
            dismissSplash()
        }
    }

    /**
     * Strictly keeps internal storefront & session/auth routes inside the app WebView
     * instead of redirecting users to Google Chrome.
     */
    private fun handleNavigation(uri: Uri): Boolean {
        val scheme = uri.scheme?.lowercase() ?: return false

        if (scheme in listOf("tel", "sms", "mailto", "whatsapp", "intent")) {
            openExternal(uri)
            return true
        }

        val host = uri.host?.lowercase() ?: ""
        val isWhatsAppOrSocialShare =
            host == "wa.me" ||
                host == "api.whatsapp.com" ||
                host == "www.facebook.com" ||
                host == "facebook.com"

        if (isWhatsAppOrSocialShare) {
            openExternal(uri)
            return true
        }

        val isInternalHost =
            (allowedHost != null && host == allowedHost) ||
                host.endsWith(".run.app") ||
                host.endsWith(".firebaseapp.com") ||
                host.endsWith(".web.app") ||
                host == "accounts.google.com"

        if (scheme == "http" || scheme == "https") {
            if (isInternalHost) {
                // Load inside the app WebView directly (never redirect to Chrome)
                val currentUrl = webView.url ?: ""
                if (currentUrl != uri.toString() && !uri.toString().contains("app=customer") && allowedHost != null && host == allowedHost) {
                    val separator = if (uri.query.isNullOrEmpty()) "?" else "&"
                    webView.loadUrl("${uri}${separator}app=customer")
                    return true
                }
                if (webView.url != uri.toString() && uri.toString() != BuildConfig.STORE_URL) {
                    return false
                }
                return false
            }
            // Genuine third-party external websites open in external browser
            openExternal(uri)
            return true
        }

        return true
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
            openExternal(Uri.parse(url))
        }
    }

    private fun buildSplashOverlay(): FrameLayout {
        return FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#064030"))
            layoutParams = FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )

            val centerBox = LinearLayout(this@MainActivity).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER
                layoutParams = FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.CENTER
                )
            }

            val logoContainer = FrameLayout(this@MainActivity).apply {
                tag = "splash_logo"
                background = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadius = dp(24).toFloat()
                    setColor(Color.parseColor("#0B6E52"))
                    setStroke(dp(2), Color.parseColor("#34A081"))
                }
                layoutParams = LinearLayout.LayoutParams(dp(92), dp(92)).apply {
                    bottomMargin = dp(20)
                }
            }

            logoContainer.addView(
                ImageView(this@MainActivity).apply {
                    setImageResource(R.drawable.ic_launcher_foreground)
                    scaleType = ImageView.ScaleType.FIT_CENTER
                    layoutParams = FrameLayout.LayoutParams(dp(72), dp(72), Gravity.CENTER)
                }
            )

            centerBox.addView(logoContainer)

            centerBox.addView(
                TextView(this@MainActivity).apply {
                    text = getString(R.string.app_name)
                    textSize = 24f
                    typeface = Typeface.DEFAULT_BOLD
                    letterSpacing = 0.06f
                    setTextColor(Color.WHITE)
                    gravity = Gravity.CENTER
                }
            )

            centerBox.addView(
                TextView(this@MainActivity).apply {
                    text = getString(R.string.app_tagline)
                    textSize = 14f
                    setTextColor(Color.parseColor("#C7E8DC"))
                    gravity = Gravity.CENTER
                    setPadding(0, dp(6), 0, dp(28))
                }
            )

            centerBox.addView(
                ProgressBar(this@MainActivity).apply {
                    indeterminateTintList =
                        android.content.res.ColorStateList.valueOf(Color.parseColor("#9DE0C6"))
                    layoutParams = LinearLayout.LayoutParams(dp(28), dp(28))
                }
            )

            addView(centerBox)
        }
    }

    private fun animateSplashLogo() {
        val logo = splashOverlay.findViewWithTag<View>("splash_logo") ?: return
        logo.scaleX = 0.85f
        logo.scaleY = 0.85f
        logo.alpha = 0f

        val set = AnimatorSet()
        set.playTogether(
            ObjectAnimator.ofFloat(logo, View.SCALE_X, 0.85f, 1.0f),
            ObjectAnimator.ofFloat(logo, View.SCALE_Y, 0.85f, 1.0f),
            ObjectAnimator.ofFloat(logo, View.ALPHA, 0f, 1f)
        )
        set.duration = 480L
        set.interpolator = DecelerateInterpolator()
        set.start()
    }

    private fun dismissSplash() {
        if (splashDismissed) return
        splashDismissed = true
        splashOverlay.animate()
            .alpha(0f)
            .setDuration(260L)
            .withEndAction { splashOverlay.visibility = View.GONE }
            .start()
    }

    private fun buildOfflineView(): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            visibility = View.GONE
            setPadding(dp(28), dp(28), dp(28), dp(28))
            setBackgroundColor(Color.parseColor("#F7F9F8"))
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
                    showNetworkBanner(true)
                    if (offlineContainer.visibility == View.VISIBLE) {
                        offlineContainer.visibility = View.GONE
                        webView.visibility = View.VISIBLE
                        webView.loadUrl(BuildConfig.STORE_URL)
                    }
                }
            }

            override fun onLost(network: Network) {
                runOnUiThread { showNetworkBanner(false) }
            }
        }
        networkCallback = callback
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                cm.registerDefaultNetworkCallback(callback)
            }
        } catch (_: Exception) {
            // Safe fallback on restricted devices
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
            // No handler installed on device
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
