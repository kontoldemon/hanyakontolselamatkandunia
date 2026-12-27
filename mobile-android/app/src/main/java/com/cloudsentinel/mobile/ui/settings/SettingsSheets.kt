package com.cloudsentinel.mobile.ui.settings

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Link
import androidx.compose.material.icons.filled.PowerSettingsNew
import androidx.compose.material.icons.filled.Security
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.cloudsentinel.mobile.core.network.MobileAlertPolicyInfo
import com.cloudsentinel.mobile.core.security.PairedSession
import com.cloudsentinel.mobile.core.theme.ElectricBlue
import com.cloudsentinel.mobile.core.theme.ElectricBlueSoft
import com.cloudsentinel.mobile.core.theme.ObsidianBg
import com.cloudsentinel.mobile.core.theme.ObsidianBorder
import com.cloudsentinel.mobile.core.theme.ObsidianSurfaceElevated
import com.cloudsentinel.mobile.core.theme.RoseCritical
import com.cloudsentinel.mobile.core.theme.TextMutedDark
import com.cloudsentinel.mobile.core.theme.TextPrimaryDark
import kotlin.math.roundToInt

internal val COOLDOWN_OPTIONS = listOf(
    0 to "0s",
    30 to "30s",
    60 to "1m",
    300 to "5m"
)

@Composable
internal fun AlertPolicySheetContent(
    policy: MobileAlertPolicyInfo,
    haptic: HapticFeedback,
    onUpdatePolicy: (MobileAlertPolicyInfo) -> Unit
) {
    var sliderRisk by remember { mutableFloatStateOf(policy.minRiskScore.toFloat()) }
    LaunchedEffect(policy.minRiskScore) {
        sliderRisk = policy.minRiskScore.toFloat()
    }

    PolicyToggleRow(
        title = "Push Notifications",
        subtitle = "Real-time threat alerts to this phone",
        checked = policy.enabled,
        onCheckedChange = { checked ->
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            onUpdatePolicy(policy.copy(enabled = checked))
        }
    )

    HorizontalDivider(color = ObsidianBorder, modifier = Modifier.padding(vertical = 8.dp))

    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Minimum Risk Score",
                    style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
                    color = TextPrimaryDark,
                    fontSize = 14.sp
                )
                Text(
                    text = "Silence events below this threshold",
                    style = MaterialTheme.typography.bodySmall,
                    color = TextMutedDark,
                    fontSize = 12.sp
                )
            }
            Text(
                text = "${sliderRisk.roundToInt()}/100",
                style = MaterialTheme.typography.labelLarge.copy(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.SemiBold
                ),
                color = RoseCritical
            )
        }
        Spacer(modifier = Modifier.height(6.dp))
        Slider(
            value = sliderRisk,
            onValueChange = { sliderRisk = (it / 5f).roundToInt() * 5f },
            onValueChangeFinished = {
                val snapped = sliderRisk.roundToInt().coerceIn(0, 100)
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onUpdatePolicy(policy.copy(minRiskScore = snapped))
            },
            valueRange = 0f..100f,
            steps = 19,
            colors = SliderDefaults.colors(
                thumbColor = Color.White,
                activeTrackColor = RoseCritical,
                inactiveTrackColor = ObsidianSurfaceElevated
            )
        )
    }

    HorizontalDivider(color = ObsidianBorder, modifier = Modifier.padding(vertical = 8.dp))

    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Text(
            text = "Per-IP Alert Cooldown",
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
            color = TextPrimaryDark,
            fontSize = 14.sp
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = "Prevent repeated alerts from the same IP",
            style = MaterialTheme.typography.bodySmall,
            color = TextMutedDark,
            fontSize = 12.sp
        )
        Spacer(modifier = Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            COOLDOWN_OPTIONS.forEach { (seconds, label) ->
                val selected = policy.cooldownSeconds == seconds
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (selected) ElectricBlue.copy(alpha = 0.18f) else ObsidianBg)
                        .border(1.dp, if (selected) ElectricBlueSoft else ObsidianBorder, RoundedCornerShape(10.dp))
                        .clickable {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onUpdatePolicy(policy.copy(cooldownSeconds = seconds))
                        }
                        .padding(vertical = 9.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = label,
                        fontFamily = FontFamily.Monospace,
                        fontSize = 12.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                        color = if (selected) ElectricBlueSoft else TextMutedDark
                    )
                }
            }
        }
    }

    HorizontalDivider(color = ObsidianBorder, modifier = Modifier.padding(vertical = 8.dp))

    PolicyToggleRow(
        title = "SSH Brute Force",
        subtitle = "Repeated failed credential attempts",
        checked = policy.notifyBruteForce,
        onCheckedChange = {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            onUpdatePolicy(policy.copy(notifyBruteForce = it))
        }
    )
    PolicyToggleRow(
        title = "Command Execution",
        subtitle = "Interactive shell commands in honeypot",
        checked = policy.notifyCommandExec,
        onCheckedChange = {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            onUpdatePolicy(policy.copy(notifyCommandExec = it))
        }
    )
    PolicyToggleRow(
        title = "CONTAINMENT Containment",
        subtitle = "Automated Azure NSG or firewall blocks",
        checked = policy.notifyContainmentBlock,
        onCheckedChange = {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            onUpdatePolicy(policy.copy(notifyContainmentBlock = it))
        }
    )
}

@Composable
internal fun SensorDefenseSheetContent(
    currentDeception: String,
    currentDryRun: Boolean,
    currentHassh: String,
    haptic: HapticFeedback,
    onUpdateRuntimeControls: (String?, Boolean?, String?) -> Unit
) {
    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Text(
            text = "Deception Level",
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
            color = TextPrimaryDark,
            fontSize = 14.sp
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = "Virtual shell depth & canary exposure",
            style = MaterialTheme.typography.bodySmall,
            color = TextMutedDark,
            fontSize = 12.sp
        )
        Spacer(modifier = Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf("full" to "Full", "restricted" to "Restricted", "listener" to "Listener").forEach { (key, label) ->
                val selected = currentDeception == key
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (selected) ElectricBlue.copy(alpha = 0.18f) else ObsidianBg)
                        .border(1.dp, if (selected) ElectricBlueSoft else ObsidianBorder, RoundedCornerShape(10.dp))
                        .clickable {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onUpdateRuntimeControls(key, null, null)
                        }
                        .padding(vertical = 9.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = label,
                        fontSize = 12.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                        color = if (selected) ElectricBlueSoft else TextMutedDark
                    )
                }
            }
        }
    }

    HorizontalDivider(color = ObsidianBorder, modifier = Modifier.padding(vertical = 10.dp))

    PolicyToggleRow(
        title = "CONTAINMENT Live Blocking",
        subtitle = if (currentDryRun) "Dry-Run simulation only (no firewall drop)" else "Enforcing real Azure NSG / firewall blocks",
        checked = !currentDryRun,
        onCheckedChange = { liveEnabled ->
            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
            onUpdateRuntimeControls(null, !liveEnabled, null)
        }
    )

    HorizontalDivider(color = ObsidianBorder, modifier = Modifier.padding(vertical = 10.dp))

    Column(modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp)) {
        Text(
            text = "HASSH Fingerprint Policy",
            style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium),
            color = TextPrimaryDark,
            fontSize = 14.sp
        )
        Spacer(modifier = Modifier.height(2.dp))
        Text(
            text = "Action when known malicious SSH tools connect",
            style = MaterialTheme.typography.bodySmall,
            color = TextMutedDark,
            fontSize = 12.sp
        )
        Spacer(modifier = Modifier.height(10.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf("monitor" to "Monitor", "drop" to "Auto-Drop").forEach { (key, label) ->
                val selected = currentHassh == key
                Box(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (selected) ElectricBlue.copy(alpha = 0.18f) else ObsidianBg)
                        .border(1.dp, if (selected) ElectricBlueSoft else ObsidianBorder, RoundedCornerShape(10.dp))
                        .clickable {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onUpdateRuntimeControls(null, null, key)
                        }
                        .padding(vertical = 9.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = label,
                        fontSize = 12.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Normal,
                        color = if (selected) ElectricBlueSoft else TextMutedDark
                    )
                }
            }
        }
    }
}

@Composable
internal fun GatewaySheetContent(session: PairedSession) {
    SettingsInfoRow(
        icon = Icons.Default.Link,
        title = "Endpoint",
        subtitle = session.serverUrl
    )
    HorizontalDivider(color = ObsidianBorder)
    SettingsInfoRow(
        icon = Icons.Default.Fingerprint,
        title = "Device ID",
        subtitle = session.deviceId,
        isMono = true
    )
    HorizontalDivider(color = ObsidianBorder)
    SettingsInfoRow(
        icon = Icons.Default.Security,
        title = "Session Token",
        subtitle = "${session.deviceToken.take(12)}..."
    )
    HorizontalDivider(color = ObsidianBorder)
    SettingsInfoRow(
        icon = Icons.Default.PowerSettingsNew,
        title = "Ingress Control",
        subtitle = "SSH honeypot"
    )
}
