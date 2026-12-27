    package com.cloudsentinel.mobile.ui.warroom

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.VerticalDivider
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Block
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cloudsentinel.mobile.R
import com.cloudsentinel.mobile.core.network.ClusterStatsResponse
import com.cloudsentinel.mobile.core.network.MobileSessionItem
import com.cloudsentinel.mobile.core.theme.AmberWarning
import com.cloudsentinel.mobile.core.theme.ElectricBlueSoft
import com.cloudsentinel.mobile.core.theme.EmeraldLive
import com.cloudsentinel.mobile.core.theme.ObsidianBg
import com.cloudsentinel.mobile.core.theme.ObsidianBorder
import com.cloudsentinel.mobile.core.theme.ObsidianCard
import com.cloudsentinel.mobile.core.theme.ObsidianSurfaceElevated
import com.cloudsentinel.mobile.core.theme.RoseCritical
import com.cloudsentinel.mobile.core.theme.TextMutedDark
import com.cloudsentinel.mobile.core.theme.TextPrimaryDark
import com.cloudsentinel.mobile.ui.components.CloudSentinelTopBar
import com.cloudsentinel.mobile.ui.components.OfflineBanner

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WarRoomScreen(
    stats: ClusterStatsResponse?,
    sessions: List<MobileSessionItem>,
    isRefreshing: Boolean,
    isSensorReachable: Boolean?,
    onRefresh: () -> Unit,
    onToggleExposure: (Boolean) -> Unit,
    onBlockIp: (String, Long?) -> Unit = { _, _ -> }
) {
    var showKillswitchConfirm by remember { mutableStateOf(false) }
    var showBlockedSheet by remember { mutableStateOf(false) }
    val exposureEnabled = stats?.ingress_exposure?.enabled ?: true
    val topOrigin = stats?.top_threat_origin
        ?.takeIf { it.isNotBlank() && it != "Unknown" }
        ?: sessions
            .mapNotNull { it.country.takeIf { country -> country.isNotBlank() && country != "Unknown" } }
            .groupingBy { it }
            .eachCount()
            .maxByOrNull { it.value }
            ?.key
        ?: "None detected"
    val haptic = LocalHapticFeedback.current
    val clipboard = LocalClipboardManager.current
    val blockedSheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    Scaffold(
        containerColor = ObsidianBg,
        topBar = {
            CloudSentinelTopBar(title = "War Room")
        }
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            OfflineBanner(visible = isSensorReachable == false)

            PullToRefreshBox(
                isRefreshing = isRefreshing,
                onRefresh = onRefresh,
                modifier = Modifier.weight(1f).fillMaxWidth()
            ) {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(20.dp)
                ) {
            // 1. Primary Ingress Control Card (Clean, calm, authoritative)
            item {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = ObsidianCard,
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(20.dp))
                ) {
                    Column(modifier = Modifier.padding(20.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                val ingressDotColor = when {
                                    isSensorReachable == false -> AmberWarning
                                    isSensorReachable == null && stats == null -> TextMutedDark
                                    exposureEnabled -> EmeraldLive
                                    else -> RoseCritical
                                }
                                val ingressLabel = when {
                                    isSensorReachable == false -> "Sensor Unreachable"
                                    isSensorReachable == null && stats == null -> "Connecting..."
                                    exposureEnabled -> "Ingress Active"
                                    else -> "Ingress Paused"
                                }
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Box(
                                        modifier = Modifier
                                            .size(8.dp)
                                            .clip(CircleShape)
                                            .background(ingressDotColor)
                                    )
                                    Spacer(modifier = Modifier.width(8.dp))
                                    Text(
                                        text = ingressLabel,
                                        style = MaterialTheme.typography.labelMedium.copy(
                                            fontWeight = FontWeight.Medium
                                        ),
                                        color = ingressDotColor
                                    )
                                }
                                Spacer(modifier = Modifier.height(6.dp))
                                Text(
                                    text = "SSH Honeypot",
                                    style = MaterialTheme.typography.titleMedium.copy(
                                        fontWeight = FontWeight.SemiBold,
                                        fontSize = 17.sp
                                    ),
                                    color = TextPrimaryDark
                                )
                            }

                            Surface(
                                shape = CircleShape,
                                color = if (exposureEnabled) RoseCritical.copy(alpha = 0.14f) else EmeraldLive.copy(alpha = 0.14f),
                                modifier = Modifier
                                    .size(42.dp)
                                    .clip(CircleShape)
                                    .clickable { showKillswitchConfirm = true }
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(
                                        imageVector = Icons.Default.PowerSettingsNew,
                                        contentDescription = if (exposureEnabled) "Pause ingress" else "Resume ingress",
                                        tint = if (exposureEnabled) RoseCritical else EmeraldLive,
                                        modifier = Modifier.size(20.dp)
                                    )
                                }
                            }
                        }

                    }
                }
            }

            // 2. Compact Unified 2x2 Overview Strip (Minimalist, space-efficient)
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = "Overview",
                        style = MaterialTheme.typography.titleSmall.copy(
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 13.sp
                        ),
                        color = TextMutedDark,
                        modifier = Modifier.padding(start = 2.dp)
                    )

                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = ObsidianCard,
                        modifier = Modifier
                            .fillMaxWidth()
                            .border(1.dp, ObsidianBorder, RoundedCornerShape(18.dp))
                    ) {
                        Column(modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(IntrinsicSize.Min)
                            ) {
                                CompactMetricCell(
                                    label = "Events",
                                    value = "${stats?.events_total ?: 0}",
                                    modifier = Modifier.weight(1f)
                                )
                                VerticalDivider(
                                    color = ObsidianBorder,
                                    thickness = 1.dp,
                                    modifier = Modifier.fillMaxHeight()
                                )
                                CompactMetricCell(
                                    label = "Avg MTTB",
                                    value = stats?.mttb_seconds
                                        ?.takeIf { it > 0 }
                                        ?.let { String.format(java.util.Locale.US, "%.1f ms", it * 1000) }
                                        ?: "--",
                                    modifier = Modifier.weight(1f)
                                )
                            }

                            HorizontalDivider(color = ObsidianBorder, thickness = 1.dp)

                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(IntrinsicSize.Min)
                            ) {
                                CompactMetricCell(
                                    label = "MITRE Hits",
                                    value = "${stats?.mitre_count ?: 0}",
                                    modifier = Modifier.weight(1f)
                                )
                                VerticalDivider(
                                    color = ObsidianBorder,
                                    thickness = 1.dp,
                                    modifier = Modifier.fillMaxHeight()
                                )
                                CompactMetricCell(
                                    label = "Blocked IPs",
                                    value = "${stats?.blocked_ips_count ?: 0}",
                                    accent = if ((stats?.blocked_ips_count ?: 0) > 0) RoseCritical else TextPrimaryDark,
                                    hint = "Manage",
                                    modifier = Modifier
                                        .weight(1f)
                                        .clickable { showBlockedSheet = true }
                                )
                            }
                        }
                    }
                }
            }

            // 3. Sensor Health Summary (Clean Grouped Key-Value Rows)
            item {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = ObsidianCard,
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, ObsidianBorder, RoundedCornerShape(20.dp))
                ) {
                    Column(modifier = Modifier.padding(20.dp)) {
                        Text(
                            text = "Sensor Health",
                            style = MaterialTheme.typography.titleSmall.copy(
                                fontWeight = FontWeight.SemiBold,
                                fontSize = 15.sp
                            ),
                            color = TextPrimaryDark
                        )

                        Spacer(modifier = Modifier.height(14.dp))

                        HealthRow(
                            label = "Status",
                            value = when {
                                isSensorReachable == false -> "Offline (Unreachable)"
                                isSensorReachable == null && stats == null -> "Connecting..."
                                else -> stats?.sensor_status ?: "Online"
                            },
                            valueColor = when {
                                isSensorReachable == false -> RoseCritical
                                isSensorReachable == null && stats == null -> TextMutedDark
                                else -> EmeraldLive
                            }
                        )
                        HorizontalDivider(
                            color = ObsidianBorder,
                            modifier = Modifier.padding(vertical = 12.dp)
                        )
                        HealthRow(
                            label = "Uptime",
                            value = formatUptime(stats?.sensor_uptime_seconds ?: 0L)
                        )
                        HorizontalDivider(
                            color = ObsidianBorder,
                            modifier = Modifier.padding(vertical = 12.dp)
                        )
                        HealthRow(
                            label = "Top Origin",
                            value = topOrigin
                        )
                        HorizontalDivider(
                            color = ObsidianBorder,
                            modifier = Modifier.padding(vertical = 12.dp)
                        )
                        val deceptionLabel = (stats?.deception_level ?: "full").replaceFirstChar { it.uppercase() }
                        val containmentLabel = if (stats?.containment_dry_run == true) "Dry Run" else "Live"
                        HealthRow(
                            label = "Defense Mode",
                            value = "$deceptionLabel · CONTAINMENT $containmentLabel"
                        )
                    }
                }
            }

            item { Spacer(modifier = Modifier.height(8.dp)) }
        }
            }
        }
    }

    if (showKillswitchConfirm) {
        AlertDialog(
            onDismissRequest = { showKillswitchConfirm = false },
            containerColor = ObsidianSurfaceElevated,
            icon = {
                Icon(
                    imageVector = Icons.Default.Warning,
                    contentDescription = null,
                    tint = if (exposureEnabled) RoseCritical else EmeraldLive,
                    modifier = Modifier.size(28.dp)
                )
            },
            title = {
                Text(
                    text = if (exposureEnabled) "Pause Honeypot Ingress?" else "Resume Honeypot Ingress?",
                    color = TextPrimaryDark,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 18.sp
                )
            },
            text = {
                Text(
                    text = if (exposureEnabled) {
                        "Incoming SSH honeypot traffic will be blocked on the sensor host firewall. The sensor daemon remains running."
                    } else {
                        "SSH honeypot traffic will be re-opened to capture incoming threat traffic."
                    },
                    color = TextMutedDark,
                    fontSize = 14.sp,
                    lineHeight = 20.sp
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        showKillswitchConfirm = false
                        onToggleExposure(!exposureEnabled)
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (exposureEnabled) RoseCritical else EmeraldLive
                    ),
                    shape = RoundedCornerShape(10.dp)
                ) {
                    Text(
                        text = if (exposureEnabled) "Pause Ingress" else "Resume Ingress",
                        fontWeight = FontWeight.SemiBold,
                        color = Color.White
                    )
                }
            },
            dismissButton = {
                TextButton(onClick = { showKillswitchConfirm = false }) {
                    Text(text = "Cancel", color = TextMutedDark)
                }
            }
        )
    }

    // Blocked IPs & Manual Quarantine Bottom Sheet
    if (showBlockedSheet) {
        BlockedIpsSheet(
            blockedList = stats?.blocked_ips.orEmpty(),
            sheetState = blockedSheetState,
            haptic = haptic,
            clipboard = clipboard,
            onDismiss = { showBlockedSheet = false },
            onBlockIp = onBlockIp
        )
    }
}
