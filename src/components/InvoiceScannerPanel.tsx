import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileScan,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { todayDhakaIso } from '../lib/creditInterest';
import { formatBDT, t } from '../lib/i18n';
import {
  compressInvoiceImageForOcr,
  defaultExpiryIso,
  matchProductForInvoiceLine,
  matchSupplierByName,
  type BatchPurchasePayload,
  type BatchPurchaseResult,
  type ExtractedInvoiceData,
} from '../lib/invoiceMatch';
import { INITIAL_CATEGORIES } from '../lib/seedData';
import type { Language, Product, ProductInternal, Supplier } from '../lib/types';

interface InvoiceScannerPanelProps {
  lang: Language;
  products: Product[];
  productInternals: ProductInternal[];
  suppliers: Supplier[];
  onClose: () => void;
  onRecordBatchPurchase: (payload: BatchPurchasePayload) => Promise<BatchPurchaseResult>;
  onStatus: (msg: string) => void;
}

interface ReviewRow {
  rowId: string;
  selected: boolean;
  /** '__new__' means create as a new product; otherwise existing product.id */
  matchProductId: string;
  confidence: 'high' | 'medium' | 'none';
  productName: string;
  generic: string;
  strength: string;
  dosageForm: string;
  packSize: string;
  manufacturer: string;
  category: string;
  batchNumber: string;
  expiryDate: string;
  qty: string;
  unitCost: string;
  sellingPrice: string;
  updateSellingPrice: boolean;
  printedMrp: number;
}

export function InvoiceScannerPanel({
  lang,
  products,
  productInternals,
  suppliers,
  onClose,
  onRecordBatchPurchase,
  onStatus,
}: InvoiceScannerPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [stage, setStage] = useState<'upload' | 'scanning' | 'review'>('upload');
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [lastImagePayload, setLastImagePayload] = useState<{
    base64: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [printedTotal, setPrintedTotal] = useState<number>(0);

  // Invoice header state
  const [supplierMode, setSupplierMode] = useState<'existing' | 'new'>(suppliers.length > 0 ? 'existing' : 'new');
  const [supplierId, setSupplierId] = useState<string>(suppliers[0]?.id || '');
  const [newSupplierName, setNewSupplierName] = useState<string>('');
  const [newSupplierPhone, setNewSupplierPhone] = useState<string>('');
  const [invoiceNumber, setInvoiceNumber] = useState<string>('');
  const [invoiceDate, setInvoiceDate] = useState<string>(todayDhakaIso());
  const [paidAmount, setPaidAmount] = useState<string>('0');

  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [saving, setSaving] = useState(false);

  const costMap = useMemo(() => {
    const map = new Map<string, number>();
    productInternals.forEach((pi) => map.set(pi.productId, pi.purchasePrice));
    return map;
  }, [productInternals]);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    products.forEach((p) => map.set(p.id, p));
    return map;
  }, [products]);

  const applyExtractedData = (data: ExtractedInvoiceData) => {
    // Match supplier
    const matchedSup = data.supplierName ? matchSupplierByName(data.supplierName, suppliers) : null;
    if (matchedSup) {
      setSupplierMode('existing');
      setSupplierId(matchedSup.id);
    } else if (data.supplierName) {
      setSupplierMode('new');
      setNewSupplierName(data.supplierName);
      setNewSupplierPhone(data.supplierPhone || '');
    } else if (suppliers.length > 0) {
      setSupplierMode('existing');
      setSupplierId(suppliers[0].id);
    }

    setInvoiceNumber(data.invoiceNumber || `INV-${String(Date.now()).slice(-6)}`);
    setInvoiceDate(data.invoiceDate || todayDhakaIso());
    setPaidAmount(data.paidAmount > 0 ? String(data.paidAmount) : '0');
    setPrintedTotal(data.totalAmount || 0);
    setNotes(data.notes || '');

    const fallbackExp = defaultExpiryIso();
    const nextRows: ReviewRow[] = data.items.map((item, idx) => {
      const match = matchProductForInvoiceLine(item, products);
      const matchedProd = match.product;
      const suggestedMrp =
        item.mrp > 0
          ? item.mrp
          : matchedProd
            ? matchedProd.sellingPrice
            : item.unitCost > 0
              ? Math.ceil(item.unitCost * 1.15)
              : 0;
      const labelName = [item.productName, item.strength].filter(Boolean).join(' ').trim();
      return {
        rowId: `row-${Date.now()}-${idx}`,
        selected: item.qty > 0 && item.unitCost > 0,
        matchProductId: matchedProd ? matchedProd.id : '__new__',
        confidence: match.confidence,
        productName: labelName || item.productName,
        generic: item.generic || '',
        strength: item.strength || '',
        dosageForm: item.dosageForm || 'Tablet',
        packSize: item.packSize || '',
        manufacturer: item.manufacturer || data.supplierName || '',
        category: INITIAL_CATEGORIES[0]?.slug || 'medicines',
        batchNumber: item.batchNumber || '',
        expiryDate: item.expiryDate || fallbackExp,
        qty: item.qty > 0 ? String(item.qty) : '1',
        unitCost: item.unitCost > 0 ? String(item.unitCost) : '0',
        sellingPrice: suggestedMrp > 0 ? String(suggestedMrp) : '0',
        updateSellingPrice: false,
        printedMrp: item.mrp || 0,
      };
    });

    setRows(nextRows);
    setStage('review');
  };

  const runExtraction = async (base64: string, mimeType: 'image/jpeg' | 'image/png' | 'image/webp') => {
    setErrorMsg('');
    setStage('scanning');
    try {
      const res = await fetch('/api/invoice/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType, lang }),
      });
      const json = (await res.json()) as ExtractedInvoiceData & { error?: string; message?: string };
      if (!res.ok) {
        let friendly = json.message || t(lang, 'ইনভয়েস পড়া সম্ভব হয়নি।', 'Could not read invoice photo.');
        if (json.error === 'api_key_missing') {
          friendly = t(
            lang,
            'সার্ভারে Gemini API Key সেট করা নেই। Settings > Secrets থেকে GEMINI_API_KEY যোগ করুন।',
            'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.'
          );
        } else if (json.error === 'quota_exceeded') {
          friendly = t(
            lang,
            'এই মুহূর্তে API সীমা শেষ হয়ে গেছে। কিছুক্ষণ পর আবার চেষ্টা করুন।',
            'API quota limit reached right now. Please try again shortly.'
          );
        } else if (json.error === 'rate_limited') {
          friendly = t(
            lang,
            'খুব কম সময়ে অনেকবার স্ক্যান করা হয়েছে। কয়েক মিনিট পর আবার চেষ্টা করুন।',
            'Too many scans in a short time. Please wait a few minutes.'
          );
        }
        setErrorMsg(friendly);
        setStage('upload');
        return;
      }

      if (!Array.isArray(json.items) || json.items.length === 0) {
        setErrorMsg(
          t(
            lang,
            'এই ছবি থেকে কোনো পণ্যের তালিকা পড়া যায়নি। অনুগ্রহ করে পরিষ্কার ও সোজা ছবি তুলুন।',
            'No product line items were detected in this photo. Please upload a clearer, well-lit image.'
          )
        );
        setStage('upload');
        return;
      }

      applyExtractedData(json);
    } catch {
      setErrorMsg(
        t(
          lang,
          'সার্ভারের সাথে সংযোগ ব্যর্থ হয়েছে। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
          'Connection to server failed. Check your connection and try again.'
        )
      );
      setStage('upload');
    }
  };

  const handleFileChosen = async (file?: File | null) => {
    if (!file) return;
    setErrorMsg('');
    try {
      const compressed = await compressInvoiceImageForOcr(file);
      setPreviewUrl(compressed.dataUrl);
      setLastImagePayload({ base64: compressed.base64, mimeType: compressed.mimeType });
      await runExtraction(compressed.base64, compressed.mimeType);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t(lang, 'ছবিটি প্রসেস করা যায়নি।', 'Could not process the selected image.')
      );
      setStage('upload');
    }
  };

  const updateRow = (rowId: string, patch: Partial<ReviewRow>) => {
    setRows((prev) => prev.map((r) => (r.rowId === rowId ? { ...r, ...patch } : r)));
  };

  const removeRow = (rowId: string) => {
    setRows((prev) => prev.filter((r) => r.rowId !== rowId));
  };

  const addBlankRow = () => {
    setRows((prev) => [
      ...prev,
      {
        rowId: `row-${Date.now()}-${prev.length}`,
        selected: true,
        matchProductId: products[0]?.id || '__new__',
        confidence: 'none',
        productName: '',
        generic: '',
        strength: '',
        dosageForm: 'Tablet',
        packSize: '',
        manufacturer: '',
        category: INITIAL_CATEGORIES[0]?.slug || 'medicines',
        batchNumber: '',
        expiryDate: defaultExpiryIso(),
        qty: '1',
        unitCost: '0',
        sellingPrice: '0',
        updateSellingPrice: false,
        printedMrp: 0,
      },
    ]);
  };

  const summary = useMemo(() => {
    const selectedRows = rows.filter((r) => r.selected);
    const total = selectedRows.reduce((sum, r) => sum + (Number(r.qty) || 0) * (Number(r.unitCost) || 0), 0);
    const paid = Math.min(total, Math.max(0, Number(paidAmount) || 0));
    const due = Math.max(0, total - paid);
    const newProdCount = selectedRows.filter((r) => r.matchProductId === '__new__').length;
    const matchedCount = selectedRows.length - newProdCount;
    return {
      selectedCount: selectedRows.length,
      matchedCount,
      newProdCount,
      total: Number(total.toFixed(2)),
      paid: Number(paid.toFixed(2)),
      due: Number(due.toFixed(2)),
    };
  }, [rows, paidAmount]);

  const handleConfirmImport = async () => {
    const chosen = rows.filter((r) => r.selected);
    if (chosen.length === 0) {
      setErrorMsg(t(lang, 'কমপক্ষে একটি পণ্য সিলেক্ট করুন।', 'Select at least one item to import.'));
      return;
    }
    if (supplierMode === 'existing' && !supplierId) {
      setErrorMsg(t(lang, 'সাপ্লায়ার নির্বাচন করুন অথবা নতুন সাপ্লায়ারের নাম দিন।', 'Select a supplier or add a new supplier.'));
      return;
    }
    if (supplierMode === 'new' && !newSupplierName.trim()) {
      setErrorMsg(t(lang, 'নতুন সাপ্লায়ারের নাম লিখুন।', 'Enter the new supplier name.'));
      return;
    }

    for (const r of chosen) {
      const qty = Number(r.qty) || 0;
      const cost = Number(r.unitCost) || 0;
      if (qty <= 0 || cost <= 0) {
        setErrorMsg(
          t(
            lang,
            `"${r.productName || 'পণ্য'}"-এর পরিমাণ ও কেনা দাম শূন্যের বেশি হতে হবে।`,
            `Quantity and unit cost must be greater than 0 for "${r.productName || 'item'}".`
          )
        );
        return;
      }
      if (r.matchProductId === '__new__' && !r.productName.trim()) {
        setErrorMsg(t(lang, 'নতুন পণ্যের নাম লিখুন।', 'Enter a product name for each new item.'));
        return;
      }
    }

    setErrorMsg('');
    setSaving(true);
    try {
      const payload: BatchPurchasePayload = {
        supplierId: supplierMode === 'existing' ? supplierId : undefined,
        newSupplier:
          supplierMode === 'new'
            ? {
                name: newSupplierName.trim(),
                phone: newSupplierPhone.trim() || 'N/A',
              }
            : undefined,
        invoiceNumber: invoiceNumber.trim() || `INV-${String(Date.now()).slice(-6)}`,
        date: invoiceDate || todayDhakaIso(),
        paidAmount: Math.max(0, Number(paidAmount) || 0),
        items: chosen.map((r) => {
          const qty = Math.max(1, Math.round(Number(r.qty) || 0));
          const unitCost = Number((Number(r.unitCost) || 0).toFixed(2));
          const sell = Number((Number(r.sellingPrice) || 0).toFixed(2));
          if (r.matchProductId === '__new__') {
            return {
              newProduct: {
                name: r.productName.trim(),
                bnName: r.productName.trim(),
                generic: r.generic.trim(),
                strength: r.strength.trim(),
                dosageForm: r.dosageForm.trim() || 'Tablet',
                packSize: r.packSize.trim(),
                manufacturer: r.manufacturer.trim(),
                category: r.category || INITIAL_CATEGORIES[0]?.slug || 'medicines',
                sellingPrice: sell > 0 ? sell : Number((unitCost * 1.15).toFixed(2)),
              },
              batchNumber: r.batchNumber.trim(),
              expiryDate: r.expiryDate || defaultExpiryIso(),
              qty,
              unitCost,
            };
          }
          return {
            existingProductId: r.matchProductId,
            batchNumber: r.batchNumber.trim(),
            expiryDate: r.expiryDate || defaultExpiryIso(),
            qty,
            unitCost,
            newSellingPrice: r.updateSellingPrice && sell > 0 ? sell : undefined,
          };
        }),
      };

      const result = await onRecordBatchPurchase(payload);
      onStatus(
        t(
          lang,
          `ইনভয়েস ${result.invoiceNumber} সেভ হয়েছে — ${result.itemCount}টি পণ্যের স্টক ও কেনা দাম আপডেট হয়েছে${result.createdProducts > 0 ? ` (${result.createdProducts}টি নতুন পণ্য যুক্ত)` : ''}। মোট বিল: ${formatBDT(result.totalAmount)}, বাকি: ${formatBDT(result.dueAmount)}।`,
          `Invoice ${result.invoiceNumber} saved — ${result.itemCount} items updated${result.createdProducts > 0 ? ` (${result.createdProducts} new created)` : ''}. Total: ${formatBDT(result.totalAmount)}, Due: ${formatBDT(result.dueAmount)}.`
        )
      );
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : t(lang, 'ইনভয়েস সেভ করা যায়নি। আবার চেষ্টা করুন।', 'Could not save invoice. Please try again.')
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white border border-[#D8E3DE] rounded-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="px-5 py-3.5 bg-[#064030] text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
              <FileScan className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-bold text-sm sm:text-base truncate">
                {t(lang, 'ইনভয়েস ছবি স্ক্যান — অটো স্টক ও কেনা দাম আপডেট', 'Invoice Photo Scan — Auto Stock & Cost Update')}
              </h2>
              <p className="text-[11px] text-white/80 truncate">
                {t(
                  lang,
                  'কোম্পানি/সাপ্লায়ারের ইনভয়েসের ছবি আপলোড করুন, রিভিউ করুন এবং এক ক্লিকে স্টক, ব্যাচ ও ক্রয়মূল্য আপডেট করুন।',
                  'Upload a supplier invoice photo, review extracted lines, and commit stock, batches, and unit cost prices in one click.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white shrink-0"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Hidden Inputs */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            void handleFileChosen(f);
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            void handleFileChosen(f);
          }}
        />

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {errorMsg && (
            <div className="p-3 bg-[#FEF2F2] border border-[#FECACA] rounded-xl text-xs text-[#991B1B] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="flex-1">{errorMsg}</span>
              <button type="button" onClick={() => setErrorMsg('')} className="text-[#991B1B]/70 hover:text-[#991B1B]">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* STAGE: Upload */}
          {stage === 'upload' && (
            <div className="space-y-4">
              <div
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  void handleFileChosen(file);
                }}
                className="border-2 border-dashed border-[#0B6E52]/35 bg-[#F4FAF7] rounded-2xl p-8 sm:p-12 text-center space-y-4"
              >
                <div className="w-14 h-14 mx-auto rounded-2xl bg-[#0B6E52]/10 text-[#0B6E52] flex items-center justify-center">
                  <Upload className="w-7 h-7" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h3 className="text-base font-bold text-[#0F1F1A]">
                    {t(lang, 'সাপ্লায়ার ইনভয়েস বা চালানের ছবি দিন', 'Upload Supplier Invoice or Challan Photo')}
                  </h3>
                  <p className="text-xs text-[#4C635A] leading-relaxed">
                    {t(
                      lang,
                      'ছবি থেকে সাপ্লায়ারের নাম, ইনভয়েস নম্বর, ওষুধের নাম, ব্যাচ, মেয়াদ, পরিমাণ ও কেনা দাম (TP) স্বয়ংক্রিয়ভাবে বের করে দেখাবে। সেভ করার আগে আপনি সব তথ্য মিলিয়ে ও এডিট করে নিতে পারবেন।',
                      'Automatically extracts supplier name, invoice number, medicine names, batch numbers, expiry dates, quantities, and unit costs. You can review and edit every line before updating stock.'
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B6E52] rounded-xl hover:bg-[#095942]"
                  >
                    <Upload className="w-4 h-4" />
                    {t(lang, 'ছবি আপলোড করুন', 'Choose Photo')}
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#0B6E52] bg-white border border-[#0B6E52]/30 rounded-xl hover:bg-[#EEF7F3]"
                  >
                    <Camera className="w-4 h-4" />
                    {t(lang, 'ক্যামেরা দিয়ে ছবি তুলুন', 'Take Photo')}
                  </button>
                </div>

                {lastImagePayload && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => void runExtraction(lastImagePayload.base64, lastImagePayload.mimeType)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B6E52] underline"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {t(lang, 'আগের ছবিটি আবার স্ক্যান করুন', 'Retry scanning last photo')}
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 bg-[#F8FAF9] border border-[#E3ECE8] rounded-xl">
                  <p className="font-semibold text-[#0F1F1A]">১. {t(lang, 'পরিষ্কার ছবি তুলুন', 'Clear photo')}</p>
                  <p className="text-[#4C635A] mt-0.5">
                    {t(lang, 'ভালো আলোতে পুরো পাতাটি সোজাভাবে ফ্রেমে রাখুন।', 'Keep the full invoice flat and well-lit.')}
                  </p>
                </div>
                <div className="p-3 bg-[#F8FAF9] border border-[#E3ECE8] rounded-xl">
                  <p className="font-semibold text-[#0F1F1A]">২. {t(lang, 'যাচাই ও মিলান', 'Review & match')}</p>
                  <p className="text-[#4C635A] mt-0.5">
                    {t(lang, 'পুরাতন ওষুধ অটো-ম্যাচ হবে, নতুন হলে সরাসরি যুক্ত হবে।', 'Existing items auto-match; new ones can be created inline.')}
                  </p>
                </div>
                <div className="p-3 bg-[#F8FAF9] border border-[#E3ECE8] rounded-xl">
                  <p className="font-semibold text-[#0F1F1A]">৩. {t(lang, 'এক ক্লিকে হিসাব আপডেট', 'One-click update')}</p>
                  <p className="text-[#4C635A] mt-0.5">
                    {t(lang, 'স্টক, ব্যাচ, কেনা দাম, দেনা ও জার্নাল একসাথে সেভ হবে।', 'Stock, batch, cost price, payable & journal update together.')}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STAGE: Scanning */}
          {stage === 'scanning' && (
            <div className="py-12 flex flex-col items-center justify-center gap-4 text-center">
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Invoice preview"
                  className="w-40 h-52 object-cover rounded-xl border border-[#D8E3DE] opacity-85 shadow-sm"
                />
              )}
              <div className="inline-flex items-center gap-2.5 text-[#0B6E52] font-semibold text-sm">
                <Loader2 className="w-5 h-5 animate-spin" />
                {t(lang, 'ইনভয়েসের তথ্য পড়া হচ্ছে... অনুগ্রহ করে অপেক্ষা করুন।', 'Reading invoice details... please wait.')}
              </div>
              <p className="text-xs text-[#4C635A] max-w-sm">
                {t(
                  lang,
                  'ওষুধের নাম, ব্যাচ, মেয়াদ, পরিমাণ ও কেনা দাম আলাদা করে সাজানো হচ্ছে।',
                  'Extracting product names, batches, expiry dates, quantities, and unit costs.'
                )}
              </p>
            </div>
          )}

          {/* STAGE: Review */}
          {stage === 'review' && (
            <div className="space-y-4">
              {/* Top: Preview + Invoice Header */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {previewUrl && (
                  <div className="lg:col-span-3 bg-[#F8FAF9] border border-[#D8E3DE] rounded-xl p-2 space-y-2">
                    <img
                      src={previewUrl}
                      alt="Uploaded supplier invoice"
                      className="w-full max-h-52 object-contain rounded-lg bg-white border border-[#E6EFEA]"
                    />
                    <div className="flex items-center justify-between gap-2 px-1">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-[11px] font-semibold text-[#0B6E52] hover:underline"
                      >
                        {t(lang, 'অন্য ছবি দিন', 'Change photo')}
                      </button>
                      {lastImagePayload && (
                        <button
                          type="button"
                          onClick={() => void runExtraction(lastImagePayload.base64, lastImagePayload.mimeType)}
                          className="text-[11px] text-[#4C635A] hover:text-[#0F1F1A] inline-flex items-center gap-1"
                        >
                          <RefreshCw className="w-3 h-3" />
                          {t(lang, 'রিস্ক্যান', 'Rescan')}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className={`${previewUrl ? 'lg:col-span-9' : 'lg:col-span-12'} bg-[#F8FAF9] border border-[#D8E3DE] rounded-xl p-3.5 space-y-3`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-[#064030]">
                      {t(lang, 'ইনভয়েসের মূল তথ্য (যাচাই করুন)', 'Invoice Header (Verify)')}
                    </h3>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setSupplierMode('existing')}
                        className={`px-2.5 py-1 rounded-md font-medium ${
                          supplierMode === 'existing' ? 'bg-[#0B6E52] text-white' : 'bg-white border border-[#D8E3DE] text-[#4C635A]'
                        }`}
                      >
                        {t(lang, 'পুরাতন সাপ্লায়ার', 'Existing supplier')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSupplierMode('new')}
                        className={`px-2.5 py-1 rounded-md font-medium ${
                          supplierMode === 'new' ? 'bg-[#0B6E52] text-white' : 'bg-white border border-[#D8E3DE] text-[#4C635A]'
                        }`}
                      >
                        {t(lang, '+ নতুন সাপ্লায়ার', '+ New supplier')}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                    {supplierMode === 'existing' ? (
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] text-[#4C635A] mb-1">{t(lang, 'সাপ্লায়ার', 'Supplier')}</label>
                        <select
                          value={supplierId}
                          onChange={(e) => setSupplierId(e.target.value)}
                          className="w-full px-2.5 py-2 border border-[#D8E3DE] rounded-lg bg-white"
                        >
                          {suppliers.map((s) => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <>
                        <div>
                          <label className="block text-[10px] text-[#4C635A] mb-1">{t(lang, 'নতুন সাপ্লায়ারের নাম *', 'New Supplier Name *')}</label>
                          <input
                            value={newSupplierName}
                            onChange={(e) => setNewSupplierName(e.target.value)}
                            placeholder="e.g. Square Pharma"
                            className="w-full px-2.5 py-2 border border-[#D8E3DE] rounded-lg bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#4C635A] mb-1">{t(lang, 'ফোন নম্বর', 'Phone')}</label>
                          <input
                            value={newSupplierPhone}
                            onChange={(e) => setNewSupplierPhone(e.target.value)}
                            placeholder="01XXXXXXXXX"
                            className="w-full px-2.5 py-2 border border-[#D8E3DE] rounded-lg bg-white"
                          />
                        </div>
                      </>
                    )}

                    <div>
                      <label className="block text-[10px] text-[#4C635A] mb-1">{t(lang, 'ইনভয়েস নম্বর', 'Invoice #')}</label>
                      <input
                        value={invoiceNumber}
                        onChange={(e) => setInvoiceNumber(e.target.value)}
                        className="w-full px-2.5 py-2 border border-[#D8E3DE] rounded-lg bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] text-[#4C635A] mb-1">{t(lang, 'ইনভয়েস তারিখ', 'Invoice Date')}</label>
                      <input
                        type="date"
                        value={invoiceDate}
                        onChange={(e) => setInvoiceDate(e.target.value)}
                        className="w-full px-2.5 py-2 border border-[#D8E3DE] rounded-lg bg-white"
                      />
                    </div>
                  </div>

                  {notes && (
                    <div className="p-2.5 bg-[#FFFBEB] border border-[#FDE68A] rounded-lg text-[11px] text-[#92400E]">
                      <strong>{t(lang, 'নোট:', 'Note:')}</strong> {notes}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#4C635A]">
                    <span className="inline-flex items-center gap-1 text-[#0B6E52] font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {t(lang, 'মিলেছে:', 'Matched:')} {summary.matchedCount}
                    </span>
                    <span className="font-semibold text-[#B45309]">
                      {t(lang, 'নতুন পণ্য:', 'New items:')} {summary.newProdCount}
                    </span>
                    {printedTotal > 0 && (
                      <span className="tabular-nums">
                        {t(lang, 'ইনভয়েসে মোট:', 'Printed total:')} <strong>{formatBDT(printedTotal)}</strong>
                        {Math.abs(printedTotal - summary.total) > 1 && (
                          <span className="ml-1 text-[#B45309]">
                            ({t(lang, 'পার্থক্য:', 'Diff:')} {formatBDT(summary.total - printedTotal)})
                          </span>
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Editable Extracted Items Table */}
              <div className="border border-[#D8E3DE] rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F4F7F5] border-b border-[#D8E3DE] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#0F1F1A]">
                    {t(lang, 'শনাক্তকৃত পণ্যের তালিকা (এডিটযোগ্য)', 'Extracted Line Items (Editable)')}
                  </span>
                  <button
                    type="button"
                    onClick={addBlankRow}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#0B6E52] bg-white border border-[#0B6E52]/25 rounded-lg hover:bg-[#EEF7F3]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {t(lang, 'লাইন যোগ করুন', 'Add line')}
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#FAFCFB] text-left text-[11px] text-[#4C635A] border-b border-[#D8E3DE]">
                      <tr>
                        <th className="py-2 px-2 w-8 text-center">
                          <input
                            type="checkbox"
                            checked={rows.length > 0 && rows.every((r) => r.selected)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setRows((prev) => prev.map((r) => ({ ...r, selected: checked })));
                            }}
                          />
                        </th>
                        <th className="py-2 px-2 min-w-[230px]">{t(lang, 'পণ্য (ম্যাচ / নতুন)', 'Product (Match / New)')}</th>
                        <th className="py-2 px-2 w-28">{t(lang, 'ব্যাচ নং', 'Batch #')}</th>
                        <th className="py-2 px-2 w-36">{t(lang, 'মেয়াদ', 'Expiry')}</th>
                        <th className="py-2 px-2 w-20 text-right">{t(lang, 'পরিমাণ', 'Qty')}</th>
                        <th className="py-2 px-2 w-28 text-right">{t(lang, 'কেনা দাম (৳)', 'Unit Cost (৳)')}</th>
                        <th className="py-2 px-2 w-32 text-right">{t(lang, 'বিক্রয়মূল্য/MRP', 'MRP / Sale')}</th>
                        <th className="py-2 px-2 w-24 text-right">{t(lang, 'মোট (৳)', 'Total')}</th>
                        <th className="py-2 px-2 w-9" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EDF2F0] tabular-nums align-top">
                      {rows.map((r) => {
                        const existing = r.matchProductId !== '__new__' ? productMap.get(r.matchProductId) : undefined;
                        const oldCost = existing ? costMap.get(existing.id) ?? 0 : 0;
                        const qtyNum = Number(r.qty) || 0;
                        const costNum = Number(r.unitCost) || 0;
                        const lineTotal = qtyNum * costNum;

                        return (
                          <tr key={r.rowId} className={r.selected ? 'bg-white' : 'bg-[#F9FBFA] opacity-60'}>
                            <td className="py-2.5 px-2 text-center">
                              <input
                                type="checkbox"
                                checked={r.selected}
                                onChange={(e) => updateRow(r.rowId, { selected: e.target.checked })}
                              />
                            </td>

                            <td className="py-2 px-2 space-y-1.5">
                              <select
                                value={r.matchProductId}
                                onChange={(e) => {
                                  const nextId = e.target.value;
                                  const nextProd = productMap.get(nextId);
                                  updateRow(r.rowId, {
                                    matchProductId: nextId,
                                    confidence: nextProd ? 'high' : 'none',
                                    sellingPrice:
                                      r.printedMrp > 0
                                        ? String(r.printedMrp)
                                        : nextProd
                                          ? String(nextProd.sellingPrice)
                                          : r.sellingPrice,
                                  });
                                }}
                                className={`w-full px-2 py-1.5 text-[11px] rounded-md border bg-white ${
                                  r.matchProductId === '__new__' ? 'border-[#F59E0B]' : 'border-[#D8E3DE]'
                                }`}
                              >
                                <option value="__new__">
                                  {t(lang, '+ নতুন পণ্য হিসেবে তৈরি করুন', '+ Create as New Product')}
                                </option>
                                {products.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {lang === 'bn' ? p.bnName || p.name : p.name} ({p.strength || p.dosageForm} · স্টক {p.availableStock})
                                  </option>
                                ))}
                              </select>

                              {r.matchProductId === '__new__' ? (
                                <div className="grid grid-cols-2 gap-1">
                                  <input
                                    value={r.productName}
                                    onChange={(e) => updateRow(r.rowId, { productName: e.target.value })}
                                    placeholder={t(lang, 'পণ্যের নাম *', 'Product name *')}
                                    className="col-span-2 px-2 py-1 text-[11px] border border-[#FCD34D] bg-[#FFFBEB] rounded"
                                  />
                                  <input
                                    value={r.generic}
                                    onChange={(e) => updateRow(r.rowId, { generic: e.target.value })}
                                    placeholder={t(lang, 'জেনেরিক', 'Generic')}
                                    className="px-2 py-1 text-[10px] border border-[#D8E3DE] rounded"
                                  />
                                  <input
                                    value={r.dosageForm}
                                    onChange={(e) => updateRow(r.rowId, { dosageForm: e.target.value })}
                                    placeholder="Tablet/Syrup"
                                    className="px-2 py-1 text-[10px] border border-[#D8E3DE] rounded"
                                  />
                                </div>
                              ) : (
                                <div className="text-[10px] text-[#4C635A] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className={r.confidence === 'high' ? 'text-[#0B6E52] font-semibold' : 'text-[#B45309] font-semibold'}>
                                    {r.confidence === 'high'
                                      ? t(lang, 'অটো-মিলেছে', 'Matched')
                                      : t(lang, 'যাচাই করুন', 'Check match')}
                                  </span>
                                  {existing && (
                                    <span>
                                      {t(lang, 'স্টক:', 'Stock:')} {existing.availableStock} →{' '}
                                      <strong className="text-[#0B6E52]">{existing.availableStock + Math.max(0, Math.round(qtyNum))}</strong>
                                    </span>
                                  )}
                                  {oldCost > 0 && Math.abs(oldCost - costNum) > 0.01 && (
                                    <span className={costNum > oldCost ? 'text-[#B91C1C] font-semibold' : 'text-[#0B6E52] font-semibold'}>
                                      {formatBDT(oldCost)} → {formatBDT(costNum)}
                                    </span>
                                  )}
                                </div>
                              )}
                            </td>

                            <td className="py-2 px-2">
                              <input
                                value={r.batchNumber}
                                onChange={(e) => updateRow(r.rowId, { batchNumber: e.target.value })}
                                placeholder="Batch"
                                className="w-full px-2 py-1.5 text-[11px] border border-[#D8E3DE] rounded-md font-mono"
                              />
                            </td>

                            <td className="py-2 px-2">
                              <input
                                type="date"
                                value={r.expiryDate}
                                onChange={(e) => updateRow(r.rowId, { expiryDate: e.target.value })}
                                className="w-full px-1.5 py-1.5 text-[11px] border border-[#D8E3DE] rounded-md"
                              />
                            </td>

                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min={1}
                                value={r.qty}
                                onChange={(e) => updateRow(r.rowId, { qty: e.target.value })}
                                className="w-full px-2 py-1.5 text-[11px] border border-[#D8E3DE] rounded-md text-right font-semibold"
                              />
                            </td>

                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={r.unitCost}
                                onChange={(e) => updateRow(r.rowId, { unitCost: e.target.value })}
                                className="w-full px-2 py-1.5 text-[11px] border border-[#D8E3DE] rounded-md text-right font-semibold"
                              />
                            </td>

                            <td className="py-2 px-2 space-y-1">
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                value={r.sellingPrice}
                                onChange={(e) => updateRow(r.rowId, { sellingPrice: e.target.value })}
                                className="w-full px-2 py-1.5 text-[11px] border border-[#D8E3DE] rounded-md text-right"
                              />
                              {r.matchProductId !== '__new__' && (
                                <label className="flex items-center justify-end gap-1 text-[10px] text-[#4C635A] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={r.updateSellingPrice}
                                    onChange={(e) => updateRow(r.rowId, { updateSellingPrice: e.target.checked })}
                                  />
                                  {t(lang, 'বিক্রয়মূল্য বদলান', 'Update MRP')}
                                </label>
                              )}
                            </td>

                            <td className="py-2.5 px-2 text-right font-bold text-[#0F1F1A] whitespace-nowrap">
                              {formatBDT(lineTotal)}
                            </td>

                            <td className="py-2 px-1 text-center">
                              <button
                                type="button"
                                onClick={() => removeRow(r.rowId)}
                                className="p-1 text-[#9CA3AF] hover:text-[#B91C1C]"
                                title={t(lang, 'লাইন মুছুন', 'Remove row')}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {rows.length === 0 && (
                        <tr>
                          <td colSpan={9} className="py-8 text-center text-xs text-[#6E857C]">
                            {t(lang, 'কোনো লাইন নেই। "লাইন যোগ করুন" বাটনে ক্লিক করুন।', 'No rows. Click "Add line" to add one.')}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer (visible during review) */}
        {stage === 'review' && (
          <div className="px-5 py-3.5 bg-[#F4F7F5] border-t border-[#D8E3DE] flex flex-wrap items-center justify-between gap-4 shrink-0">
            <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
              <div>
                <p className="text-[10px] text-[#4C635A]">{t(lang, 'মোট ইনভয়েস বিল', 'Invoice Total')}</p>
                <p className="text-base font-bold text-[#0F1F1A]">{formatBDT(summary.total)}</p>
              </div>
              <div>
                <label className="block text-[10px] text-[#4C635A]">{t(lang, 'এখন পরিশোধ (৳)', 'Paid Now (৳)')}</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  className="w-28 px-2 py-1 text-xs font-bold border border-[#D8E3DE] rounded-lg bg-white"
                />
              </div>
              <div>
                <p className="text-[10px] text-[#4C635A]">{t(lang, 'বাকি (সাপ্লায়ার দেনা)', 'Supplier Due')}</p>
                <p className={`text-base font-bold ${summary.due > 0 ? 'text-[#B45309]' : 'text-[#0B6E52]'}`}>
                  {formatBDT(summary.due)}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="px-4 py-2 text-xs font-medium bg-white border border-[#D8E3DE] rounded-xl hover:bg-[#FAFCFB]"
              >
                {t(lang, 'বাতিল', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={saving || summary.selectedCount === 0}
                onClick={() => void handleConfirmImport()}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-[#0B6E52] rounded-xl hover:bg-[#095942] disabled:opacity-50"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    {t(lang, 'আপডেট হচ্ছে...', 'Updating...')}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    {t(
                      lang,
                      `স্টক ও ক্রয় আপডেট করুন (${summary.selectedCount})`,
                      `Update Stock & Purchase (${summary.selectedCount})`
                    )}
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
