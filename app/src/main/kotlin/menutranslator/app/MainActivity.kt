package menutranslator.app

import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val reader = MenuReader(applicationContext)
        setContent {
            MaterialTheme {
                var rows by remember { mutableStateOf<List<MenuRow>>(emptyList()) }
                var status by remember { mutableStateOf("Pilih foto menu") }
                val scope = rememberCoroutineScope()
                val picker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
                    if (uri == null) return@rememberLauncherForActivityResult
                    status = "Membaca menu..."
                    scope.launch {
                        runCatching { reader.read(uri) }
                            .onSuccess { rows = it; status = if (it.isEmpty()) "Tidak ada item terbaca" else "" }
                            .onFailure { status = "Gagal: ${it.message}" }
                    }
                }
                Column(Modifier.padding(16.dp)) {
                    Button(onClick = { picker.launch("image/*") }) { Text("Pilih foto menu") }
                    if (status.isNotEmpty()) Text(status)
                    LazyColumn {
                        items(rows) { r ->
                            Column(Modifier.padding(vertical = 8.dp)) {
                                Text(r.translated, style = MaterialTheme.typography.titleMedium)
                                Text(r.original)
                                Text(r.originalPrice + (r.converted?.let { "  $it" } ?: ""))
                                if (r.doubtful) Text("Harga meragukan, cek menu asli")
                            }
                        }
                    }
                }
            }
        }
    }
}
