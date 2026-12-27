# Viva Q&A — CloudSentinel

Last updated: 2026-12-03.

This is a practice bank, not a script. Answers are in Malay with English technical terms. If the viva is in English, keep the same structure and swap the opening sentence.

**Rule:** every claim must point to evidence. If you do not know, say so and name the check you would run. Do not invent numbers.

---

## A. Positioning and contribution

### Q1. What is the main contribution of this project?

**Jawapan cadangan:**
Bukan honeypot baru. Sumbangan utama ialah **closed-loop containment untuk honeypot dalam Azure**: event -> risk/MITRE -> Event Grid -> Azure Function -> NSG deny rule dengan TTL, dan kami ukur masa block (MTTB). Ini melengkapkan honeypot open source yang biasanya berhenti pada log dan dashboard. Kami juga integrasikan HASSH, MITRE, risk, dashboard, dan Android companion dalam satu pipeline.

**Bukti:** live deployment Azure, NSG rule `cs-block-*`, MTTB `117.35 ms` (sensor-side), 610 tests / 99.01% coverage (snapshot 2026-12-03).

### Q2. Why not just use Cowrie, T-Pot, or ELK?

**Jawapan cadangan:**
Mereka kuat pada emulation dan analytics, dan kami tidak mendakwa lebih baik pada lapisan itu. Cowrie fokus SSH/Telnet emulation; T-Pot membungkus banyak honeypot dengan ELK/Kibana; ELK ialah analytics, bukan honeypot. Kelemahan mereka untuk kajian ini ialah **response**: blocking biasanya add-on (fail2ban/CrowdSec/script) dan bukan laluan cloud-native yang diukur. Kami ambil konsep honeypot yang sama dan fokus pada containment automatik serta latency.

**Bukti:** comparison matrix dalam report/literature review; architecture diagram; NSG path.

### Q3. Is this just integration? Where is the research?

**Jawapan cadangan:**
Integration memang sebahagian daripada sumbangan, tetapi bukan sekadar pasang tools. Kami reka threat model, pipeline risk/MITRE/HASSH, mekanisme TTL dan cleanup, fallback host-agent, serta **evaluation** yang mengukur MTTB dan mengesahkan NSG block. FYP tidak memerlukan algoritma baru; ia memerlukan masalah yang jelas, reka bentuk, dan bukti. Novelty di sini ialah komposisi dan pengukuran, bukan honeypot emulation.

### Q4. What is your research question?

**Jawapan cadangan:**
"Can a cloud-native CONTAINMENT pipeline reduce time-to-block for SSH honeypot events compared with an alert-only or manual workflow, at a cost suitable for a single-node deployment?" Kami jawab sebahagiannya dengan MTTB sensor-side dan live NSG verification; full end-to-end enforcement latency masih future work.

### Q5. What makes your project "powerful" compared with open source?

**Jawapan cadangan:**
Empat perkara: (1) closed-loop response, bukan alert sahaja; (2) cloud-native Azure NSG dengan managed identity, Event Grid, Function, dan TTL; (3) MTTB sebagai metrik yang diukur; (4) live dengan serangan sebenar dan dashboard/Android. Open source masih lebih kuat pada kedalaman emulation dan analytics; kami tidak bertanding di situ.

---

## B. Architecture and detection

### Q6. Walk me through one attack from connection to block.

**Jawapan cadangan:**
Attacker masuk melalui port 22 (redirect) atau 2222, kemudian HTTP 8081 atau DNS 53/udp untuk honeypot lain. Sensor rekod sesi, kira HASSH/GeoIP, map command ke MITRE, dan kira risk. Event masuk Redis Stream, kemudian ClickHouse, Socket.io, dashboard, dan mobile. Jika risk cukup dan IP bukan allowlist/private, CONTAINMENT publish ke Event Grid; Function cipta NSG deny rule dan queue untuk delete selepas TTL.

### Q7. What is HASSH and why does it matter?

**Jawapan cadangan:**
HASSH ialah fingerprint client SSH berdasarkan senarai algorithm dalam KEXINIT, sama seperti JA3 untuk TLS. Ia membantu kenal botnet/tool yang sama walaupun IP berubah. Kami parse KEX sebenar; hash sintetik `client:`/`unknown-kex` dibuang. Contoh hash sebenar dari `ssh-keyscan`: `0aa516aa4b28cae900741cb9578e527e`.

### Q8. How does MITRE mapping work?

**Jawapan cadangan:**
Command ditapis melalui rule set dan dipetakan ke teknik ATT&CK. Catalog kami ada 20 teknik, 17 daripadanya boleh dipetakan dari command. Mapping menyumbang kepada risk dan menerangkan tingkah laku attacker, tetapi bukan satu-satunya penentu block.

**Bukti:** `artifacts/ttp-coverage.md`.

### Q9. What does the machine learning do? Does it block attackers?

**Jawapan cadangan:**
IsolationForest menganalisis 16 feature command (panjang, pipe, redirect, wget/curl, base64, reverse shell, dll.) dan memberi anomaly score sebagai **analyst signal**. Ia tidak membuat keputusan block. Block dibuat oleh rule risk/MITRE dalam CONTAINMENT. Model retrain dari 100 command terakhir dan state disimpan dalam `anomaly_model.json`.

**Jangan cakap:** "ML yang block attacker." Itu salah dan senang dipatahkan.

### Q10. Why put an LLM inside a honeypot? Isn't that risky?

**Jawapan cadangan:**
LLM hanya digunakan sebagai fallback untuk output terminal apabila sandbox Docker/gVisor tiada, supaya attacker tidak nampak "Sandbox error". LLM tidak execute command dan tiada akses host. Kami hadkan 8s timeout, 20 panggilan/sesi dan 200/jam, redact secrets, dan boleh guna mock tanpa key. Ia untuk deception, bukan execution.

---

## C. Response and MTTB

### Q11. How does the Azure block actually work?

**Jawapan cadangan:**
CONTAINMENT hantar CloudEvent ke Event Grid. Function sahkan IP public dan bukan allowlist, kemudian cipta NSG deny rule pada priority 100-199, dan hantar queue message untuk delete selepas TTL (3600s). Timer `cleanup_expired` setiap 5 minit menjadi backstop. Queue unblock akan skip rule yang masih aktif, jadi mesej lama tidak boleh padam block baru.

### Q12. What is MTTB and how did you measure it?

**Jawapan cadangan:**
MTTB = mean time to block, dari detection ke block action. Kami rekod timestamp dalam CONTAINMENT dan simpan `mttb_ms`. Local dry-run median `0.962 ms`; live manual block `117.35 ms`. Untuk Azure, nilai ini ialah **sensor-side publish time**, bukan masa penuh NSG enforce.

### Q13. So is 117 ms the real time until the attacker is blocked?

**Jawapan cadangan:**
Tidak. Itu sensor-side. Full end-to-end latency dari event ke NSG rule aktif belum diukur secara sistematik. Kami sahkan rule wujud dan berfungsi, tetapi bukan latency penuh. Future work: guna timestamp Azure Activity Log dan ujian sambungan selepas rule aktif.

**Jangan cakap:** "117 ms ialah full block time." Itu overclaim.

### Q14. What happens if Event Grid or the Function fails?

**Jawapan cadangan:**
Ada dua lapisan. Pertama, sensor juga publish ke Redis host-agent channel sebagai fallback untuk block di VM. Kedua, Function ada queue delete dan timer cleanup untuk TTL. Jika Event Grid gagal sepenuhnya, Azure NSG block tidak berlaku; itu limitation yang kami nyatakan, dan host-agent fallback mengurangkan risiko.

### Q15. How do you avoid blocking legitimate users?

**Jawapan cadangan:**
CONTAINMENT hanya block IP public, bukan private/loopback/link-local, dan skip allowlist (admin IP serta range private). Risk threshold 70, score capped 100, TTL 1 jam, dan manual unblock tersedia. Contoh: `109.160.32.132` menghasilkan 17,920 event tetapi risk max 59, jadi tidak diblok; `92.118.39.56` melepasi threshold melalui shell-detector commands (historically 95-155 sebelum cap; sekarang max 100), jadi diblok.

---

## D. Security and ethics

### Q16. How is the dashboard and mobile app secured?

**Jawapan cadangan:**
Dashboard guna password + OTP + Turnstile + HMAC session cookie; `OTP_SECRET` wajib dan tiada fallback password. Response ada CSP, HSTS, COOP/CORP, frame denial. Stream token diambil melalui route session-gated, bukan dalam public JS. Mobile guna device token `cs_mob_*` yang di-hash, scoped ke `/mobile/*`, dan boleh revoke; FCM guna service account di server.

### Q17. Is it ethical to collect attacker data?

**Jawapan cadangan:**
Kami hanya kumpul metadata serangan (IP, command, session) untuk penyelidikan, bukan data peribadi pengguna biasa. Honeypot tidak menyimpan credential sebenar dan tidak memberi akses host. Data disimpan dalam ClickHouse dengan retention yang ditetapkan, dan kajian mengikut polisi universiti. Kami tidak menyerang balik.

### Q18. Could the LLM leak secrets or be prompt-injected?

**Jawapan cadangan:**
Prompt melalui redaction pattern-based, dan LLM tidak ada akses ke fail host atau shell. Attacker command memang untrusted input; itu sebab kami hadkan output kepada terminal deception dan bukan tool execution. Jika data tidak boleh keluar, `LLM_PROVIDER=mock` atau local model digunakan.

### Q19. Is the system production-ready?

**Jawapan cadangan:**
Ia **live production deployment dalam bentuk single-node pilot**, bukan HA production service. Kami ada satu sensor VM, satu ClickHouse VM, auto-shutdown malam, dan tiada on-call/SLA. Untuk production sebenar, perlu HA, backup restore drill, monitoring/alerting, load test, dan secret rotation. Kami nyatakan ini sebagai future work, bukan claim.

---

## E. Evaluation and limitations

### Q20. What evidence shows the system actually works?

**Jawapan cadangan:**
Live Azure deployment; serangan sebenar dari Internet; NSG deny rule dicipta dan dipadam selepas TTL; DNS `example.com` -> `10.0.0.4`; HTTP `/wp-login.php` 200 dan `/.env` fake creds; SSH scan menghasilkan HASSH sebenar; manual block MTTB `117.35 ms`; 610 tests / 99.01% coverage (snapshot 2026-12-03).

### Q21. What are the biggest limitations?

**Jawapan cadangan:**
Single node dan tiada HA; MTTB sensor-side, bukan full NSG latency; HTTP/DNS honeypot cetek berbanding Cowrie/T-Pot; ML hanya signal analisis; FCM key perlu restore selepas rebuild; admin SSH IP dynamic; auto-shutdown bermakna sensor tiada 24/7.

### Q22. Why Azure and not AWS or a VPS?

**Jawapan cadangan:**
Azure for Students memberi kredit dan managed services yang sesuai: NSG, Event Grid, Function dengan managed identity, Key Vault, dan private ClickHouse VM. Ia membolehkan kajian cloud-native CONTAINMENT tanpa mengurus broker atau cluster. VPS murah tetapi tidak memberi NSG/Event Grid sebagai bahagian response.

### Q23. What is the cost?

**Jawapan cadangan:**
Deallocated floor sekitar `$0.14/hari` (~$4/bulan) untuk disk, static IP, storage, dan DNS. Bila dua VM hidup, sekitar `$0.105/jam` (~$2.53/hari). Auto-shutdown 23:00 MYT mengawal kos; tiada auto-start.

### Q24. What would you do next if you had more time?

**Jawapan cadangan:**
Tiga perkara: (1) ukur full end-to-end MTTB dari event ke NSG rule aktif menggunakan Azure Activity Log; (2) backup restore drill dan HA/monitoring; (3) comparative evaluation dengan Cowrie/T-Pot pada detection depth dan containment. Itu akan menjawab soalan yang paling kritikal dengan lebih kuat.

---

## F. Jawapan untuk soalan perangkap

### "Sistem awak lebih bagus daripada Cowrie/T-Pot, kan?"

**Jawapan:**
Tidak pada kedalaman honeypot. Cowrie/T-Pot lebih matang pada emulation dan analytics. Kami fokus pada containment automatik dan pengukuran latency, dan kami akui perbezaan itu.

### "MTTB 117 ms tu bermakna attacker kena block dalam 117 ms?"

**Jawapan:**
Tidak. Itu sensor-side publish time. Full NSG enforcement latency belum diukur; kami hanya sahkan rule dicipta dan berfungsi.

### "ML awak yang decide block, betul?"

**Jawapan:**
Tidak. ML ialah anomaly signal untuk analisis. Block decision guna risk/MITRE rules dengan threshold 70.

### "Ini production-ready, kan?"

**Jawapan:**
Ia live single-node pilot, bukan HA production. Kami ada real deployment dan real traffic, tetapi production hardening masih future work.

### "Kalau saya matikan Event Grid, apa jadi?"

**Jawapan:**
Azure NSG block tidak berlaku. Host-agent Redis fallback masih boleh block di VM, dan queue/timer cleanup mengurus rule sedia ada. Ini limitation yang kami nyatakan.

---

### Q25. How is the threat score calculated? Why is 100 rare?

**Jawapan cadangan:**
Skor mengukur **kepelbagaian bukti**, bukan bilangan ulangan. Setiap teknik MITRE menyumbang sekali per session dengan berat 5-30 mengikut jenis (discovery rendah, persistence/impact tinggi). Satu event dihadkan kepada 40 mata, jadi satu command tidak boleh terus 100. Login gagal memberi floor sehingga 60, dan bonus geo/MISP/AbuseIPDB/client-version hanya sekali. Untuk capai 100, attacker perlu rantai multi-stage: contoh execution + ingress + persistence + credential access + impact. Teknik kritikal (T1098, T1486, T1003, T1496, T1505.003) masih block di bawah threshold 70, jadi tindakan serius tidak diabaikan.

**Bukti:** `10× id` kekal sekitar 5-10; satu event `risk_score=100` tanpa teknik hanya 25; rantai 4 stage sampai 100. Tests: `test_containment_scoring_model.py`.

---

## G. Ayat selamat untuk pembentangan

- "The system is deployed live on Azure as a single-node pilot."
- "The contribution is the containment loop and its measured latency, not a new honeypot emulator."
- "MTTB is recorded sensor-side; full NSG enforcement latency is future work."
- "The ML model is an analyst signal; containment is rule-based."
- "We reuse honeypot concepts from open source and focus on cloud-native response."

## H. Jangan cakap

- "Kami lebih bagus daripada Cowrie/T-Pot."
- "MTTB 117 ms ialah full block time."
- "ML yang block attacker."
- "Production-ready with high availability."
- "100% detection, zero false positive."
- "Kami tak ada limitation."
