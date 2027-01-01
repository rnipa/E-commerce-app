import { useEffect, useState } from 'react';
import { ArrowLeft, Smartphone, GitBranch, ShieldCheck } from 'lucide-react';
import { t } from '../lib/i18n';
import type { Language } from '../lib/types';

interface AndroidOverviewProps {
  lang: Language;
  onBack: () => void;
}

interface AppVersionInfo {
  appName: string;
  packageName: string;
  latestVersion: string;
  minSupportedVersion: string;
  releaseNotesBn: string;
  releaseNotesEn: string;
  workflowFile: string;
}

export function AndroidOverview({ lang, onBack }: AndroidOverviewProps) {
  const [versionInfo, setVersionInfo] = useState<AppVersionInfo | null>(null);

  useEffect(() => {
    fetch('/api/android/app-version')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setVersionInfo(d))
      .catch(() => null);
  }, []);

  return (
    <div className="min-h-screen bg-[#F7F9F8]">
      <header className="bg-white border-b border-[#DCE5E1] px-4 md:px-6 h-14 flex items-center justify-between">
        <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-sm text-[#4F635B] hover:text-[#13221D]">
          <ArrowLeft className="w-4 h-4" />
          {t(lang, 'স্টোরে ফিরে যান', 'Back to Store')}
        </button>
        <span className="font-semibold text-[#0B6B4F] text-sm">RUBAIYA PHARMACY · Android</span>
      </header>

      <main className="max-w-4xl mx-auto px-4 md:px-6 py-10 space-y-6">
        <div className="bg-white border border-[#DCE5E1] rounded-2xl p-8 space-y-4">
          <div className="flex items-center gap-3">
            <Smartphone className="w-7 h-7 text-[#0B6B4F]" />
            <div>
              <h1 className="text-2xl font-bold text-[#13221D]">
                {t(lang, 'নেটিভ অ্যান্ড্রয়েড কাস্টমার অ্যাপ', 'Native Android Customer App')}
              </h1>
              <p className="text-sm text-[#4F635B]">Kotlin · Jetpack Compose · Material 3 · Gradle</p>
            </div>
          </div>

          <p className="text-sm text-[#2C4039] leading-relaxed">
            {t(
              lang,
              'এই রিপোজিটরির /android ফোল্ডারে সম্পূর্ণ নেটিভ Kotlin + Jetpack Compose অ্যাপের সোর্স কোড রয়েছে (কোনো WebView র্যাপার নয়)। এটি ওয়েবসাইটের একই কেন্দ্রীয় REST API ও ইনভেন্টরি ব্যবহার করে।',
              'The /android folder contains the native Kotlin + Jetpack Compose source project (not a WebView wrapper), connected to the same central REST API and inventory.'
            )}
          </p>

          {versionInfo && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#EDF2F0] text-sm">
              <div>
                <p className="text-xs text-[#72857E]">Package</p>
                <p className="font-mono text-xs mt-1">{versionInfo.packageName}</p>
              </div>
              <div>
                <p className="text-xs text-[#72857E]">Latest Version</p>
                <p className="font-semibold mt-1">{versionInfo.latestVersion}</p>
              </div>
              <div>
                <p className="text-xs text-[#72857E]">Release Note</p>
                <p className="text-xs mt-1 text-[#4F635B]">
                  {lang === 'bn' ? versionInfo.releaseNotesBn : versionInfo.releaseNotesEn}
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-[#DCE5E1] rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-[#0B6B4F]" />
              <h2 className="font-semibold text-[#13221D]">GitHub Actions APK Build</h2>
            </div>
            <p className="text-xs text-[#4F635B] leading-relaxed">
              Workflow file: <code className="font-mono bg-[#F7F9F8] px-1.5 py-0.5 rounded">.github/workflows/build-android-apk.yml</code>
            </p>
            <p className="text-xs text-[#4F635B] leading-relaxed">
              Push to <code className="font-mono">main</code> or trigger <code className="font-mono">workflow_dispatch</code> to build the debug APK artifact automatically on Ubuntu with JDK 17 & Android SDK.
            </p>
          </div>

          <div className="bg-white border border-[#DCE5E1] rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#0B6B4F]" />
              <h2 className="font-semibold text-[#13221D]">Security & Separation</h2>
            </div>
            <p className="text-xs text-[#4F635B] leading-relaxed">
              No payment gateway secret keys, courier secrets, or SMS/WhatsApp tokens are stored inside the APK. All verification runs strictly on the server.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
