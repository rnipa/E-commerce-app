package bd.com.rubaiyapharmacy.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

private val PharmacyGreen = Color(0xFF0B6B4F)
private val PharmacySoft = Color(0xFFEBF5F1)
private val CanvasBg = Color(0xFFF7F9F8)

data class StoreProduct(
    val id: String,
    val name: String,
    val brand: String,
    val packSize: String,
    val priceBdt: Double,
    val rxRequired: Boolean
)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = PharmacyGreen,
                    onPrimary = Color.White,
                    surface = Color.White,
                    background = CanvasBg
                )
            ) {
                RubaiyaPharmacyApp()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RubaiyaPharmacyApp() {
    var activeTab by remember { mutableStateOf("home") }
    var cartCount by remember { mutableIntStateOf(0) }
    var search by remember { mutableStateOf("") }

    // Synchronize from central API endpoint BuildConfig.API_BASE_URL in production client repository layer
    val catalog = remember {
        listOf(
            StoreProduct("prod-1", "Daily Multivitamin Supplement", "CareCore Essentials", "30 Tablets", 410.0, false),
            StoreProduct("prod-2", "Family First Aid Box", "MediShield Care", "1 Box", 820.0, false),
            StoreProduct("prod-3", "Digital Upper-Arm BP Monitor", "PulseCheck Medical", "1 Unit", 2590.0, false),
            StoreProduct("prod-4", "Gentle Baby Care Lotion & Wash", "GentleLeaf Baby", "2 × 200ml", 695.0, false),
            StoreProduct("prod-5", "Hydrating Derma Cleanser & Cream", "DermaCalm Clinical", "1 Duo Set", 1090.0, false)
        )
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("রুবিয়া ফার্মেসি", fontWeight = FontWeight.Bold, color = PharmacyGreen) },
                actions = {
                    TextButton(onClick = { activeTab = "cart" }) {
                        Text("কার্ট ($cartCount)", color = PharmacyGreen, fontWeight = FontWeight.SemiBold)
                    }
                }
            )
        },
        bottomBar = {
            NavigationBar(containerColor = Color.White) {
                listOf("home" to "হোম", "shop" to "দোকান", "orders" to "অর্ডার", "account" to "অ্যাকাউন্ট")
                    .forEach { (id, label) ->
                        NavigationBarItem(
                            selected = activeTab == id,
                            onClick = { activeTab = id },
                            icon = {},
                            label = { Text(label) }
                        )
                    }
            }
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .background(CanvasBg)
                .padding(padding)
                .padding(16.dp)
        ) {
            when (activeTab) {
                "home", "shop" -> {
                    OutlinedTextField(
                        value = search,
                        onValueChange = { search = it },
                        placeholder = { Text("ওষুধ বা ব্র্যান্ড খুঁজুন...") },
                        modifier = Modifier.fillMaxWidth()
                    )
                    Spacer(Modifier.height(12.dp))
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(catalog.filter {
                            search.isBlank() || it.name.contains(search, ignoreCase = true)
                        }) { item ->
                            Card(
                                colors = CardDefaults.cardColors(containerColor = Color.White),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(Modifier.padding(16.dp)) {
                                    Text("${item.brand} · ${item.packSize}", style = MaterialTheme.typography.bodySmall, color = Color(0xFF4F635B))
                                    Spacer(Modifier.height(4.dp))
                                    Text(item.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                    Spacer(Modifier.height(8.dp))
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        Text("৳${item.priceBdt.toInt()}", fontWeight = FontWeight.Bold, color = PharmacyGreen)
                                        Button(
                                            onClick = { cartCount += 1 },
                                            colors = ButtonDefaults.buttonColors(containerColor = PharmacySoft, contentColor = PharmacyGreen)
                                        ) {
                                            Text("কার্টে যোগ")
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                "cart" -> {
                    Text("শপিং কার্ট ($cartCount)", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(8.dp))
                    Text("Connects directly to central API: ${BuildConfig.API_BASE_URL}", style = MaterialTheme.typography.bodySmall, color = Color(0xFF4F635B))
                }
                "orders" -> {
                    Text("আমার অর্ডার ও ট্র্যাকিং", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(8.dp))
                    Text("Order status, COD tracking, and delivery updates sync with the central backend.", style = MaterialTheme.typography.bodyMedium)
                }
                "account" -> {
                    Text("গ্রাহক অ্যাকাউন্ট", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(8.dp))
                    Text("API Base: ${BuildConfig.API_BASE_URL}", style = MaterialTheme.typography.bodySmall, color = Color(0xFF4F635B))
                    Spacer(Modifier.height(6.dp))
                    Text("No secret payment or courier keys are stored inside this APK.", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
    }
}
