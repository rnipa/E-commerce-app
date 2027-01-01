plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

fun resolveCustomerStoreUrl(): String {
    val defaultUrl = "https://ais-pre-d5luzvfufz2r26xdkpphyn-438660352098.asia-east1.run.app"
    val raw = System.getenv("RUBAIYA_API_BASE_URL")
        ?.trim()
        ?.takeIf { it.isNotEmpty() }
        ?: defaultUrl
    val cleanBase = raw.trimEnd('/').replace("\\", "").replace("\"", "")
    return if (cleanBase.contains("app=customer")) {
        cleanBase
    } else if (cleanBase.contains("?")) {
        "$cleanBase&app=customer"
    } else {
        "$cleanBase?app=customer"
    }
}

android {
    namespace = "bd.com.rubaiyapharmacy.app"
    compileSdk = 34

    defaultConfig {
        applicationId = "bd.com.rubaiyapharmacy.app"
        minSdk = 24
        targetSdk = 34
        versionCode = 5
        versionName = "1.4.0"

        val customerStoreUrl = resolveCustomerStoreUrl()
        buildConfigField("String", "STORE_URL", "\"$customerStoreUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.9.0")
    implementation("androidx.swiperefreshlayout:swiperefreshlayout:1.1.0")
}
