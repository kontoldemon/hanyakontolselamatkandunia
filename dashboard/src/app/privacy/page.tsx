import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = {
    title: "Privacy Policy | CloudSentinel",
    description: "Privacy Policy for CloudSentinel Mobile Companion and Web Security Dashboard.",
};

export default function PrivacyPolicyPage() {
    return (
        <main className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#050505] dark:text-slate-100 flex items-center justify-center py-6 px-4 sm:px-6">
            <div className="w-full max-w-4xl bg-white dark:bg-[#0a0a0a] border border-slate-200 dark:border-white/10 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between gap-4 border-b border-slate-100 dark:border-white/10 pb-3.5">
                    <div className="flex items-center gap-3">
                        <Image
                            src="/shield-logo.png"
                            alt="CloudSentinel"
                            width={36}
                            height={36}
                            className="rounded-xl"
                        />
                        <div>
                            <h1 className="text-lg font-bold tracking-tight">CloudSentinel Privacy Policy</h1>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Effective: 3 Dec 2026 · Package: com.cloudsentinel.mobile
                            </p>
                        </div>
                    </div>
                    <Link
                        href="/signin"
                        className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400 hover:bg-blue-600/20 transition shrink-0"
                    >
                        Dashboard
                    </Link>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <section className="rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] p-3.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">1. Overview</h2>
                        <p className="text-justify">
                            CloudSentinel Mobile Companion is an administrative security monitoring client built for
                            authorized operators to connect to their self-hosted CloudSentinel sensor and automated response gateway.
                            We do not sell, rent, or share user data with third-party advertisers.
                        </p>
                    </section>

                    <section className="rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] p-3.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">2. Camera Permission (QR Pairing)</h2>
                        <p className="text-justify">
                            The app requests <code className="font-mono text-[11px] px-1 py-0.5 rounded bg-slate-200/70 dark:bg-white/10">CAMERA</code> solely
                            to scan pairing QR codes from your CloudSentinel dashboard. Frames are processed locally
                            via Google ML Kit and are never recorded, stored, or transmitted.
                        </p>
                    </section>

                    <section className="rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] p-3.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">3. Push Notifications &amp; Storage</h2>
                        <p className="text-justify">
                            When paired, the app registers a Firebase Cloud Messaging (FCM) token and device model name
                            with your sensor exclusively to deliver threat alerts. Pairing credentials are stored
                            locally using Jetpack EncryptedSharedPreferences.
                        </p>
                    </section>

                    <section className="rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/60 dark:bg-white/[0.02] p-3.5 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <h2 className="text-sm font-semibold text-slate-900 dark:text-white">4. Network &amp; Data Retention</h2>
                        <p className="text-justify">
                            All communication between the mobile app and your sensor uses HTTPS/TLS. You can unlink
                            your device anytime from Settings in the app or the Web Dashboard, which immediately
                            revokes the device token on the sensor.
                        </p>
                    </section>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-100 dark:border-white/10 pt-3 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                        5. Privacy or data removal inquiries:{" "}
                        <a
                            href="mailto:i24107504@student.usas.edu.my"
                            className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                        >
                            i24107504@student.usas.edu.my
                        </a>
                    </span>
                    <span>CloudSentinel FYP · Read-only legal notice</span>
                </div>
            </div>
        </main>
    );
}
