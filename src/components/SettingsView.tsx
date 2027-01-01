import { useEffect, useRef, useState } from 'react';
import {
  Database,
  Download,
  ImagePlus,
  LogOut,
  Save,
  Trash2,
  UserPlus,
} from 'lucide-react';
import {
  addOrUpdateAdmin,
  listAdmins,
  removeAdmin,
  saveBusinessSettings,
} from '../lib/db';
import { compressImageBlob } from '../lib/imageUtils';
import { exportCatalogueToExcel, exportFullBackupJson } from '../lib/priceListParser';
import { PWAInstallButton } from './ui/PWAInstallButton';
import type {
  AdminUser,
  BusinessSettings,
  Category,
  Product,
  QuotationRecord,
} from '../types';

export function SettingsView({
  settings,
  settingsExists,
  isAdminUser,
  currentUid,
  currentEmail,
  categories,
  products,
  quotations,
  onSettingsSaved,
  onSignOut,
  onNotify,
}: {
  settings: BusinessSettings;
  settingsExists: boolean;
  isAdminUser: boolean;
  currentUid: string;
  currentEmail: string;
  categories: Category[];
  products: Product[];
  quotations: QuotationRecord[];
  onSettingsSaved: () => Promise<void>;
  onSignOut: () => void;
  onNotify: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const logoRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({
    businessName: settings.businessName,
    addressLine1: settings.addressLine1,
    addressLine2: settings.addressLine2,
    phonesText: settings.phoneNumbers.join(', '),
    email: settings.email,
    gstin: settings.gstin,
    stateName: settings.stateName,
    stateCode: settings.stateCode,
    quotePrefix: settings.quotePrefix,
    nextQuoteSeq: String(settings.nextQuoteSeq || 1),
    defaultValidity: settings.defaultValidity,
    defaultTerms: settings.defaultTerms,
    bankDetails: settings.bankDetails,
    logoDataUrl: settings.logoDataUrl,
  });
  const [saving, setSaving] = useState(false);

  // Team Access
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [staffUid, setStaffUid] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffName, setStaffName] = useState('');
  const [staffRole, setStaffRole] = useState<'staff' | 'admin'>('staff');
  const [addingStaff, setAddingStaff] = useState(false);

  useEffect(() => {
    if (isAdminUser) {
      listAdmins().then(setAdmins).catch(() => {});
    }
  }, [isAdminUser]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveBusinessSettings(
        {
          businessName: form.businessName,
          addressLine1: form.addressLine1,
          addressLine2: form.addressLine2,
          phoneNumbers: form.phonesText.split(',').map((p) => p.trim()).filter(Boolean),
          email: form.email,
          gstin: form.gstin,
          stateName: form.stateName,
          stateCode: form.stateCode,
          quotePrefix: form.quotePrefix,
          nextQuoteSeq: Number(form.nextQuoteSeq) || 1,
          defaultValidity: form.defaultValidity,
          defaultTerms: form.defaultTerms,
          bankDetails: form.bankDetails,
          logoDataUrl: form.logoDataUrl,
        },
        currentUid,
        settingsExists,
      );
      await onSettingsSaved();
      onNotify('success', 'Business settings saved.');
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressImageBlob(file, 220);
      setForm((p) => ({ ...p, logoDataUrl: compressed.dataUrl }));
      onNotify('info', 'Logo loaded. Click Save Settings to apply.');
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to load logo.');
    } finally {
      if (logoRef.current) logoRef.current.value = '';
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staffUid.trim() || !staffEmail.trim()) return;
    setAddingStaff(true);
    try {
      await addOrUpdateAdmin({
        uid: staffUid.trim(),
        email: staffEmail.trim(),
        displayName: staffName.trim() || staffEmail.trim(),
        role: staffRole,
        addedBy: currentUid,
      });
      setStaffUid('');
      setStaffEmail('');
      setStaffName('');
      const refreshed = await listAdmins();
      setAdmins(refreshed);
      onNotify('success', 'Authorized user saved.');
    } catch (error) {
      onNotify('error', error instanceof Error ? error.message : 'Failed to add user.');
    } finally {
      setAddingStaff(false);
    }
  };

  return (
    <div className="space-y-5 pb-12">
      {/* Business Profile */}
      <form onSubmit={handleSaveSettings} className="bg-white border border-surface-border rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold text-ink">Business Settings</h1>
            <p className="text-xs text-ink-muted">Printed on quotation PDFs and WhatsApp summaries.</p>
          </div>
          <div className="flex items-center gap-2">
            <PWAInstallButton variant="outline" label="Install App" className="min-h-[38px] px-3 text-xs" />
            <button
              type="button"
              onClick={onSignOut}
              className="min-h-[38px] px-3.5 rounded-xl border border-surface-border text-xs font-semibold text-ink-secondary hover:bg-surface-muted inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>

        <div className="flex items-center gap-4 p-3.5 rounded-xl bg-canvas border border-surface-border">
          {form.logoDataUrl ? (
            <img src={form.logoDataUrl} alt="Business logo" className="w-16 h-16 rounded-xl object-contain bg-white border border-surface-border" />
          ) : (
            <div className="w-16 h-16 rounded-xl bg-brand-soft text-brand font-extrabold text-lg flex items-center justify-center">
              MD
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input ref={logoRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => handleLogoUpload(e.target.files?.[0])} />
            <button
              type="button"
              onClick={() => logoRef.current?.click()}
              className="min-h-[38px] px-3.5 rounded-xl bg-brand text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              Upload Logo
            </button>
            {form.logoDataUrl && (
              <button
                type="button"
                onClick={() => setForm((p) => ({ ...p, logoDataUrl: '' }))}
                className="min-h-[38px] px-3 rounded-xl border border-surface-border text-xs font-semibold text-[#B91C1C] cursor-pointer"
              >
                Remove
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Business Name</label>
            <input type="text" required value={form.businessName} onChange={(e) => setForm((p) => ({ ...p, businessName: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl border border-surface-border text-sm font-semibold" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Address Line 1</label>
            <input type="text" value={form.addressLine1} onChange={(e) => setForm((p) => ({ ...p, addressLine1: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl border border-surface-border text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Address Line 2</label>
            <input type="text" value={form.addressLine2} onChange={(e) => setForm((p) => ({ ...p, addressLine2: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl border border-surface-border text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Contact Numbers (comma separated)</label>
            <input type="text" value={form.phonesText} onChange={(e) => setForm((p) => ({ ...p, phonesText: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl border border-surface-border text-sm font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">GSTIN</label>
            <input type="text" value={form.gstin} onChange={(e) => setForm((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))} placeholder="Optional GSTIN" className="w-full min-h-[44px] px-3 rounded-xl border border-surface-border text-sm font-mono uppercase" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl border border-surface-border text-sm" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Quotation Prefix</label>
            <input type="text" value={form.quotePrefix} onChange={(e) => setForm((p) => ({ ...p, quotePrefix: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl border border-surface-border text-sm font-mono" />
          </div>
          <div>
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Next Quotation Sequence</label>
            <input type="number" min="1" value={form.nextQuoteSeq} onChange={(e) => setForm((p) => ({ ...p, nextQuoteSeq: e.target.value }))} className="w-full min-h-[44px] px-3 rounded-xl border border-surface-border text-sm font-mono tabular-nums" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Bank Details (printed on PDF)</label>
            <textarea rows={2} value={form.bankDetails} onChange={(e) => setForm((p) => ({ ...p, bankDetails: e.target.value }))} placeholder="Bank Name, Account No., IFSC Code" className="w-full p-3 rounded-xl border border-surface-border text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-ink-secondary mb-1">Default Terms &amp; Conditions</label>
            <textarea rows={4} value={form.defaultTerms} onChange={(e) => setForm((p) => ({ ...p, defaultTerms: e.target.value }))} className="w-full p-3 rounded-xl border border-surface-border text-xs" />
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || !isAdminUser}
          className="min-h-[46px] px-6 rounded-xl bg-brand text-white text-sm font-semibold hover:bg-brand-dark inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
        {!isAdminUser && (
          <p className="text-xs text-ink-muted">Only administrators can edit firm settings.</p>
        )}
      </form>

      {/* Export & Backup */}
      <section className="bg-white border border-surface-border rounded-2xl p-5 space-y-3">
        <h2 className="text-base font-bold text-ink inline-flex items-center gap-2">
          <Database className="w-4 h-4 text-brand" />
          Backup &amp; Export
        </h2>
        <p className="text-xs text-ink-muted">
          Download your live product catalogue to Excel or export a complete JSON backup of categories, products, and quotation history.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              exportCatalogueToExcel(products);
              onNotify('success', 'Exported product catalogue to Excel.');
            }}
            className="min-h-[44px] px-5 rounded-xl bg-ink text-white text-sm font-semibold hover:bg-ink-soft inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Catalogue (Excel)
          </button>
          <button
            type="button"
            onClick={() => {
              exportFullBackupJson({ categories, products, quotations });
              onNotify('success', 'Downloaded JSON database backup.');
            }}
            className="min-h-[44px] px-5 rounded-xl border border-surface-border bg-white text-ink text-sm font-semibold hover:bg-surface-muted inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            Export Backup (JSON)
          </button>
        </div>
      </section>

      {/* Authorized Team Members */}
      {isAdminUser && (
        <section className="bg-white border border-surface-border rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="text-base font-bold text-ink inline-flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-brand" />
              Authorized Staff &amp; Admins
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Signed in as {currentEmail}. To let another shop employee sign in, ask them to sign in once and copy their User ID, then add it below.
            </p>
          </div>

          <form onSubmit={handleAddStaff} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input type="text" required placeholder="User ID (UID)" value={staffUid} onChange={(e) => setStaffUid(e.target.value)} className="sm:col-span-3 min-h-[42px] px-3 rounded-xl border border-surface-border text-xs font-mono" />
            <input type="email" required placeholder="Google Email" value={staffEmail} onChange={(e) => setStaffEmail(e.target.value)} className="sm:col-span-4 min-h-[42px] px-3 rounded-xl border border-surface-border text-xs" />
            <input type="text" placeholder="Name" value={staffName} onChange={(e) => setStaffName(e.target.value)} className="sm:col-span-2 min-h-[42px] px-3 rounded-xl border border-surface-border text-xs" />
            <select value={staffRole} onChange={(e) => setStaffRole(e.target.value as 'staff' | 'admin')} className="sm:col-span-1 min-h-[42px] px-2 rounded-xl border border-surface-border text-xs">
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" disabled={addingStaff} className="sm:col-span-2 min-h-[42px] rounded-xl bg-brand text-white text-xs font-semibold cursor-pointer">
              {addingStaff ? 'Adding...' : 'Add User'}
            </button>
          </form>

          {admins.length > 0 && (
            <div className="divide-y divide-surface-divider border border-surface-border rounded-xl overflow-hidden">
              {admins.map((u) => (
                <div key={u.uid} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-bold text-ink truncate">{u.displayName || u.email}</div>
                    <div className="text-ink-muted font-mono truncate">{u.email} · {u.role}</div>
                  </div>
                  <button
                    type="button"
                    aria-label="Remove user"
                    onClick={async () => {
                      await removeAdmin(u.uid);
                      setAdmins(await listAdmins());
                      onNotify('success', 'Removed user access.');
                    }}
                    className="p-2 rounded-lg text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
