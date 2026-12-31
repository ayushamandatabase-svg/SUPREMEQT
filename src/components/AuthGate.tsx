import { Copy, LogOut, ShieldCheck } from 'lucide-react';
import type { User } from 'firebase/auth';
import { BrandMark } from './ui/BrandMark';

const HERO_IMAGE_SRC = '/src/assets/images/md_sales_hero_1798718755260.jpg';

export function AuthGate({
  user,
  authError,
  signingIn,
  unauthorized,
  onSignIn,
  onSignOut,
  onCopyUid,
}: {
  user: User | null;
  authError: string;
  signingIn: boolean;
  unauthorized: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onCopyUid: (uid: string) => void;
}) {
  return (
    <div className="min-h-screen bg-[#FAF8F8] flex flex-col lg:grid lg:grid-cols-12">
      {/* Left: Brand & Sign In */}
      <div className="lg:col-span-5 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-white border-b lg:border-b-0 lg:border-r border-[#E5DFE0]">
        <div className="flex items-center gap-3">
          <BrandMark size={40} />
          <div className="min-w-0">
            <div className="text-base font-extrabold tracking-tight text-[#1D1618] leading-tight truncate">
              M D SALES CORPORATION
            </div>
            <div className="text-xs text-[#7C7073] leading-tight">
              Crossing Kabari Bazar · Khurja, UP
            </div>
          </div>
        </div>

        <div className="my-10 lg:my-0 max-w-md">
          {!unauthorized ? (
            <>
              <h1
                className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#1D1618] leading-[1.15] mb-4"
                style={{ textWrap: 'balance' }}
              >
                Catalogue and smart GST quotations, built for speed.
              </h1>
              <p className="text-sm sm:text-base text-[#584E51] leading-relaxed mb-7">
                Upload PDF or Excel price lists, match product photos from ZIP archives,
                apply category and item discounts accurately, and share A4 quotation PDFs on WhatsApp.
              </p>

              <button
                type="button"
                disabled={signingIn}
                onClick={onSignIn}
                className="w-full min-h-[50px] px-5 py-3 rounded-xl bg-[#6B1228] text-white text-sm font-semibold hover:bg-[#520D1F] active:scale-[0.99] transition-all flex items-center justify-center gap-3 shadow-sm cursor-pointer disabled:opacity-60"
              >
                <ShieldCheck className="w-5 h-5" />
                {signingIn ? 'Signing in...' : 'Sign in with Google'}
              </button>

              {authError && (
                <p className="mt-4 text-xs font-medium text-[#8E152B] bg-[#FDF5F7] border border-[#EBCAD3] rounded-xl p-3">
                  {authError}
                </p>
              )}
            </>
          ) : (
            <div className="bg-[#FDF5F7] border border-[#EBCAD3] rounded-2xl p-5">
              <h1 className="text-xl font-bold text-[#1D1618] mb-2">
                Staff Access Required
              </h1>
              <p className="text-sm text-[#584E51] leading-relaxed mb-4">
                Signed in as <span className="font-semibold text-[#1D1618]">{user?.email}</span>.
                This Google account has not been added as an authorized staff member yet.
                Share your User ID below with the administrator to grant access inside Settings.
              </p>
              {user?.uid && (
                <button
                  type="button"
                  onClick={() => onCopyUid(user.uid)}
                  className="w-full min-h-[44px] mb-3 px-3 rounded-xl bg-white border border-[#E5DFE0] text-xs font-mono text-[#1D1618] flex items-center justify-between gap-2 cursor-pointer hover:bg-[#F2EFEF]"
                >
                  <span className="truncate">{user.uid}</span>
                  <Copy className="w-4 h-4 shrink-0 text-[#6B1228]" />
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="w-full min-h-[44px] px-4 rounded-xl bg-[#6B1228] text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-[#520D1F] cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign out and switch account
              </button>
            </div>
          )}
        </div>

        <div className="text-xs text-[#7C7073] space-y-1">
          <div className="font-medium text-[#584E51]">
            Crossing Kabari Bazar, Khurja, Uttar Pradesh - 203131
          </div>
          <div className="tabular-nums font-mono">
            9897048915 · 9897067915 · 9897648915
          </div>
        </div>
      </div>

      {/* Right: Studio Hero Image */}
      <div className="lg:col-span-7 relative min-h-[220px] sm:min-h-[300px] lg:min-h-screen overflow-hidden bg-[#F2EFEF]">
        <img
          src={HERO_IMAGE_SRC}
          alt="Pipes, fittings and brass valves arranged for M D Sales Corporation"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#390714]/80 via-[#390714]/20 to-transparent flex items-end p-6 sm:p-10 lg:p-14">
          <div className="text-white max-w-lg">
            <div className="text-xs font-medium text-[#F8D8DF] mb-1">
              Pipes · Fittings · Water Tanks · Pumps &amp; Valves
            </div>
            <h2 className="text-xl sm:text-2xl font-bold leading-snug">
              One workspace for price lists, product images, and instant WhatsApp quotations.
            </h2>
          </div>
        </div>
      </div>
    </div>
  );
}
