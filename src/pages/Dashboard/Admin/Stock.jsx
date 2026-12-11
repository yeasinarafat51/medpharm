import { useState, useEffect, useMemo } from "react";
import axios from "axios";
import Swal from "sweetalert2";
import {
  FaBoxes,
  FaPlus,
  FaSearch,
  FaSyncAlt,
  FaBuilding,
  FaCapsules,
  FaHistory,
  FaWarehouse,
  FaTruckLoading,
  FaCheckCircle,
  FaCalendarAlt,
} from "react-icons/fa";

const API_URL = (
  import.meta.env.VITE_API_URL || "https://medpharm-server-3.onrender.com"
).trim();

const DEFAULT_MED_IMG =
  "https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=400&auto=format&fit=crop&q=80";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MIN_STOCK_PRODUCTS = 100;
const HISTORY_STORAGE_KEY = "novacare_stock_history_7d";

const companies = [
  { name: "All Companies", value: "" },
  { name: "Square", value: "Square" },
  { name: "Unimed Unihealth", value: "Unimed Unihealth" },
  { name: "Aci", value: "Aci" },
  { name: "Opsonin", value: "Opsonin" },
  { name: "Popular", value: "Popular" },
  { name: "Ibn-Sina", value: "Ibnsina" },
  { name: "SKF", value: "SKF" },
  { name: "Radiant", value: "Radiant" },
  { name: "Aristopharma", value: "Aristopharma" },
];

const getCreatedTimestamp = (med) => {
  if (med?.createdAt) {
    const t = new Date(med.createdAt).getTime();
    if (!isNaN(t)) return t;
  }
  if (med?.addedAt) {
    const t = new Date(med.addedAt).getTime();
    if (!isNaN(t)) return t;
  }
  if (typeof med?._id === "string" && /^[a-f0-9]{24}$/i.test(med._id)) {
    return parseInt(med._id.substring(0, 8), 16) * 1000;
  }
  return 0;
};

const loadSevenDayHistoryFromStorage = () => {
  const cutoff = Date.now() - SEVEN_DAYS_MS;
  try {
    // নতুন ৭-দিনের কী এবং পুরোনো কী দুটো থেকেই ডেটা পড়া
    const rawNew = localStorage.getItem(HISTORY_STORAGE_KEY);
    const rawOld = localStorage.getItem("novacare_stock_history");
    const parsed = rawNew
      ? JSON.parse(rawNew)
      : rawOld
        ? JSON.parse(rawOld)
        : [];

    if (!Array.isArray(parsed)) return [];

    return parsed
      .map((item) => ({
        ...item,
        timestamp:
          typeof item.timestamp === "number"
            ? item.timestamp
            : Number(item.id) || Date.now(),
      }))
      .filter((item) => item.timestamp >= cutoff);
  } catch {
    return [];
  }
};

export default function Stock({
  externalMedicines = [],
  onUpdateStock,
  onNavigateToStore,
  onNavigateToAdd,
  onNavigateToStockOut,
}) {
  const [medicines, setMedicines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);

  // সার্চ, কোম্পানি ফিল্টার ও ডিসপ্লে লিমিট (মিনিমাম ১০০টি)
  const [search, setSearch] = useState("");
  const [selectedCompany, setSelectedCompany] = useState("");
  const [showAllProducts, setShowAllProducts] = useState(false);

  // ইনপুট বক্সের স্টেট (ডিফল্টভাবে খালি থাকবে)
  const [addQtyMap, setAddQtyMap] = useState({});

  // শেষবার স্টক বাড়ানো ওষুধের হাইলাইট আইডি
  const [lastUpdatedId, setLastUpdatedId] = useState(null);
  const [updatingId, setUpdatingId] = useState(null);

  // হিস্ট্রি ট্যাব: 'dispatch' (৭ দিনের স্টক অ্যাড) | 'new-added' (৭ দিনে নতুন যোগ হওয়া ওষুধ)
  const [historyTab, setHistoryTab] = useState("dispatch");

  // ৭ দিনের স্টক পাঠানোর ইতিহাস
  const [history, setHistory] = useState(() =>
    loadSevenDayHistoryFromStorage(),
  );

  // React 19 purity rule অনুযায়ী ৭ দিনের কাটঅফ টাইমস্ট্যাম্প
  const [cutoffMs] = useState(() => Date.now() - SEVEN_DAYS_MS);

  // ১. ডাটাবেজ থেকে সম্পূর্ণ মেডিসিন লোড (Initial Mount)
  useEffect(() => {
    let isMounted = true;

    const initLoad = async () => {
      try {
        const res = await axios.get(`${API_URL}/api/medicines`, {
          timeout: 15000,
        });

        if (!isMounted) return;

        const list =
          res.data?.medicines || (Array.isArray(res.data) ? res.data : []);

        if (Array.isArray(list) && list.length > 0) {
          setMedicines(list);
        } else if (externalMedicines && externalMedicines.length > 0) {
          setMedicines(externalMedicines);
        }
      } catch (err) {
        console.warn("Using external medicines fallback:", err?.message);
        if (isMounted && externalMedicines && externalMedicines.length > 0) {
          setMedicines(externalMedicines);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    initLoad();
    return () => {
      isMounted = false;
    };
  }, [externalMedicines]);

  // ম্যানুয়াল রিফ্রেশ হ্যান্ডলার
  const loadMedicines = async () => {
    try {
      setIsSyncing(true);
      const res = await axios.get(`${API_URL}/api/medicines`, {
        timeout: 15000,
      });

      const list =
        res.data?.medicines || (Array.isArray(res.data) ? res.data : []);

      if (Array.isArray(list) && list.length > 0) {
        setMedicines(list);
      }
    } catch (err) {
      console.warn("Refresh failed:", err?.message);
    } finally {
      setIsSyncing(false);
    }
  };

  // ৭ দিনের হিস্ট্রি লোকাল স্টোরেজে সংরক্ষণ (৭ দিনের বেশি পুরোনো বাদ যাবে)
  useEffect(() => {
    try {
      const valid7d = history.filter((item) => item.timestamp >= cutoffMs);
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(valid7d));
    } catch {
      // ignore storage quota errors
    }
  }, [history, cutoffMs]);

  // ৭ দিনে ডাটাবেজে যোগ হওয়া নতুন প্রোডাক্ট ও স্টক অ্যাড করা আইটেম শনাক্তকরণ
  const { recentAddedMedicines, recentRestockedIdSet } = useMemo(() => {
    const restockedIds = new Set(
      history
        .filter((h) => h.timestamp >= cutoffMs && h.medicineId)
        .map((h) => h.medicineId),
    );

    const added7d = medicines
      .filter((m) => getCreatedTimestamp(m) >= cutoffMs)
      .sort((a, b) => getCreatedTimestamp(b) - getCreatedTimestamp(a));

    return {
      recentAddedMedicines: added7d,
      recentRestockedIdSet: restockedIds,
    };
  }, [medicines, history, cutoffMs]);

  // ফিল্টার, সার্চ এবং মিনিমাম ১০০ প্রোডাক্ট লজিক
  const { filteredMedicines, displayedMedicines } = useMemo(() => {
    let result = [...medicines];

    if (selectedCompany) {
      const compLower = selectedCompany.toLowerCase();
      result = result.filter(
        (m) =>
          (m.company || "").toLowerCase() === compLower ||
          (compLower === "ibnsina" &&
            (m.company || "").toLowerCase().includes("ibn")),
      );
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (m) =>
          (m.medicineName || "").toLowerCase().includes(q) ||
          (m.genericName || "").toLowerCase().includes(q) ||
          (m.company || "").toLowerCase().includes(q),
      );
    }

    // সাজানো: শেষ আপডেট -> ৭ দিনে নতুন যোগ/রিস্টক হওয়া -> বাকিগুলো নাম অনুসারে
    result.sort((a, b) => {
      if (a._id === lastUpdatedId) return -1;
      if (b._id === lastUpdatedId) return 1;

      const a7d =
        recentRestockedIdSet.has(a._id) || getCreatedTimestamp(a) >= cutoffMs
          ? 1
          : 0;
      const b7d =
        recentRestockedIdSet.has(b._id) || getCreatedTimestamp(b) >= cutoffMs
          ? 1
          : 0;
      if (b7d !== a7d) return b7d - a7d;

      return (a.medicineName || "").localeCompare(b.medicineName || "");
    });

    // সার্চ/কোম্পানি ফিল্টার বা "সব দেখুন" চালু না থাকলে কমপক্ষে ১০০টি প্রোডাক্ট দেখাবে
    const limit =
      showAllProducts || search.trim() || selectedCompany
        ? result.length
        : Math.max(MIN_STOCK_PRODUCTS, recentAddedMedicines.length);

    return {
      filteredMedicines: result,
      displayedMedicines: result.slice(0, limit),
    };
  }, [
    medicines,
    selectedCompany,
    search,
    lastUpdatedId,
    showAllProducts,
    recentRestockedIdSet,
    recentAddedMedicines.length,
    cutoffMs,
  ]);

  // ৭ দিনের মোট হিস্ট্রি সামারি
  const historySummary = useMemo(() => {
    const valid = history.filter((item) => item.timestamp >= cutoffMs);
    const totalQty = valid.reduce(
      (sum, item) => sum + (Number(item.addedAmount) || 0),
      0,
    );
    return {
      entries: valid,
      totalCount: valid.length,
      totalQty,
    };
  }, [history, cutoffMs]);

  const getAddAmount = (id) => {
    return addQtyMap[id] !== undefined ? addQtyMap[id] : "";
  };

  const setAddAmount = (id, val) => {
    if (val === "" || /^\d+$/.test(val)) {
      setAddQtyMap((prev) => ({ ...prev, [id]: val }));
    }
  };

  // ========================================================
  // স্টক বৃদ্ধি হ্যান্ডলার (+৭ দিনের হিস্ট্রিতে সেভ)
  // ========================================================
  const handleAddStock = async (med, customAmount) => {
    let amountToAdd = 0;

    if (customAmount !== undefined) {
      amountToAdd = customAmount;
    } else {
      const rawVal = getAddAmount(med._id);
      amountToAdd = parseInt(rawVal, 10);

      if (isNaN(amountToAdd) || amountToAdd <= 0) {
        Swal.fire({
          toast: true,
          position: "top-end",
          icon: "warning",
          title: "স্টক সংখ্যা লিখুন",
          text: "কত পিস পাঠাতে চান তা ইনপুট বক্সে লিখুন অথবা +১ বাটন চাপুন।",
          timer: 2200,
          showConfirmButton: false,
        });
        return;
      }
    }

    const currentStock = Number(med.stock) || 0;
    const newStock = currentStock + amountToAdd;

    try {
      setUpdatingId(med._id);

      setMedicines((prev) =>
        prev.map((item) =>
          item._id === med._id ? { ...item, stock: newStock } : item,
        ),
      );

      if (typeof onUpdateStock === "function") {
        onUpdateStock(med._id, newStock);
      }

      window.dispatchEvent(
        new CustomEvent("novacare_stock_updated", {
          detail: { medicineId: med._id, newStock, addedAmount: amountToAdd },
        }),
      );

      await axios.put(`${API_URL}/api/medicines/${med._id}`, {
        ...med,
        stock: newStock,
      });

      setLastUpdatedId(med._id);

      const now = new Date();
      const newEntry = {
        id: `${now.getTime()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: now.getTime(),
        medicineId: med._id,
        medicineName: med.medicineName,
        company: med.company || "NovaCare",
        addedAmount: amountToAdd,
        oldStock: currentStock,
        newStock: newStock,
        date: now.toLocaleDateString("bn-BD", {
          day: "numeric",
          month: "short",
        }),
        time: now.toLocaleTimeString("bn-BD", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      };

      // ৭ দিনের সব হিস্ট্রি সংরক্ষণ (কোনো ১৫টি সীমা নেই)
      const sevenDaysCutoff = Date.now() - SEVEN_DAYS_MS;
      setHistory((prev) => [
        newEntry,
        ...prev.filter((item) => item.timestamp >= sevenDaysCutoff),
      ]);

      setAddQtyMap((prev) => ({ ...prev, [med._id]: "" }));

      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: `স্টক যুক্ত হয়েছে! (+${amountToAdd} pcs)`,
        text: `${med.medicineName}: ${currentStock} ➔ ${newStock} টি হয়েছে`,
        showConfirmButton: false,
        timer: 1800,
      });
    } catch (error) {
      console.error("Stock addition failed:", error);
      Swal.fire({
        icon: "error",
        title: "স্টক আপডেট ব্যর্থ",
        text: error?.message || "সার্ভারে কানেক্ট করা যায়নি!",
      });
      loadMedicines();
    } finally {
      setUpdatingId(null);
    }
  };

  const handleClearHistory = () => {
    setHistory([]);
    localStorage.removeItem(HISTORY_STORAGE_KEY);
    localStorage.removeItem("novacare_stock_history");
  };

  return (
    <div className="min-h-screen bg-slate-50 py-6 px-3 sm:px-6">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* =========================================================
            ১. শীর্ষ ব্যানার
        ========================================================= */}
        <div className="rounded-3xl bg-gradient-to-r from-slate-950 via-teal-950 to-emerald-950 p-5 sm:p-7 text-white shadow-xl border border-teal-500/30">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 text-slate-950 shadow-lg font-black text-xl">
                  <FaWarehouse />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                      NovaCare ওষুধ স্টক ইন ও রিস্টক রুম
                    </h1>
                    <span className="rounded-full bg-emerald-500/25 border border-emerald-400/40 px-2.5 py-0.5 text-[10px] font-black uppercase text-emerald-300">
                      ⚡ LIVE STOCK DISPATCH
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-teal-200/90 font-medium mt-0.5">
                    মিনিমাম ১০০টি প্রোডাক্ট প্রদর্শন ও বিগত ৭ দিনের সম্পূর্ণ
                    স্টক/প্রোডাক্ট যোগ করার ইতিহাস
                  </p>
                </div>
              </div>

              {/* স্ট্যাটাস ব্যাজ */}
              <div className="mt-4 flex flex-wrap items-center gap-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 px-3 py-1 font-black text-emerald-300">
                  <FaBoxes className="text-[11px]" />
                  <span>মোট ওষুধ: {medicines.length} টি</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/20 border border-teal-500/30 px-3 py-1 font-bold text-teal-200">
                  <FaCheckCircle className="text-[10px] text-teal-400" />
                  <span>
                    প্রদর্শিত: {displayedMedicines.length} টি (Min 100)
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-400/30 px-3 py-1 font-bold text-amber-200">
                  <FaCalendarAlt className="text-[10px]" />
                  <span>
                    ৭ দিনের হিস্ট্রি: {historySummary.totalCount} বার (+
                    {historySummary.totalQty} পিস)
                  </span>
                </span>
              </div>
            </div>

            {/* অ্যাকশন বাটনসমূহ */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={loadMedicines}
                disabled={loading || isSyncing}
                className="flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 px-3.5 py-2.5 text-xs font-bold text-white transition active:scale-95 cursor-pointer"
              >
                <FaSyncAlt
                  className={
                    loading || isSyncing ? "animate-spin text-teal-300" : ""
                  }
                />
                <span>রিফ্রেশ</span>
              </button>

              {onNavigateToStore && (
                <button
                  type="button"
                  onClick={onNavigateToStore}
                  className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 px-4 py-2.5 text-xs font-black text-white shadow-md transition active:scale-95 cursor-pointer"
                >
                  <FaCapsules />
                  <span>💊 All Medicines ক্যাটালগ</span>
                </button>
              )}

              {onNavigateToStockOut && (
                <button
                  type="button"
                  onClick={onNavigateToStockOut}
                  className="flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 px-3.5 py-2.5 text-xs font-black text-white shadow-md transition active:scale-95 cursor-pointer"
                >
                  <span>🚨 স্টক আউট (≤২)</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* =========================================================
            ২. লাইভ সার্চ ও কোম্পানি ফিল্টার
        ========================================================= */}
        <div className="rounded-2xl bg-white p-4 shadow-sm border border-slate-200 space-y-3">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="relative flex-1">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="যে ওষুধের স্টক পাঠাতে চান তা খুঁজুন (যেমন: Ace 500, Rosuva, Napa, Seclo...)..."
                className="w-full rounded-xl border border-slate-300 py-3 pl-10 pr-9 text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20 bg-slate-50 focus:bg-white transition"
              />
              <FaSearch className="absolute left-3.5 top-3.5 text-slate-400 text-xs" />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 text-xs bg-slate-200 rounded-full h-5 w-5 flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            {selectedCompany && (
              <button
                type="button"
                onClick={() => setSelectedCompany("")}
                className="rounded-xl bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2 text-xs font-bold hover:bg-rose-100 transition whitespace-nowrap self-start md:self-auto cursor-pointer"
              >
                রিসেট ফিল্টার
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 scrollbar-none text-xs">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1">
              <FaBuilding className="text-[10px]" />
              <span>কোম্পানি:</span>
            </span>
            {companies.map((c) => (
              <button
                key={c.value || "all"}
                type="button"
                onClick={() => setSelectedCompany(c.value)}
                className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                  selectedCompany === c.value
                    ? "bg-teal-700 text-white shadow-xs"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
        </div>

        {/* =========================================================
            ৩. মূল লেআউট: ওষুধের তালিকা (Min 100) ও ৭ দিনের হিস্ট্রি
        ========================================================= */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* বাম পাশ: মেডিসিন তালিকা */}
          <div className="lg:col-span-8 rounded-3xl bg-white shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
              <div>
                <h2 className="text-base font-black text-slate-900 flex items-center gap-2 flex-wrap">
                  <span>ঔষধের তালিকা ও স্টক কন্ট্রোল</span>
                  <span className="rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-black text-teal-800">
                    {displayedMedicines.length} / {filteredMedicines.length} টি
                  </span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  কমপক্ষে ১০০টি প্রোডাক্ট দেখানো হচ্ছে • ৭ দিনে রিস্টক/নতুন যোগ
                  করা ওষুধগুলো সবার উপরে
                </p>
              </div>

              {filteredMedicines.length > displayedMedicines.length && (
                <button
                  type="button"
                  onClick={() => setShowAllProducts(true)}
                  className="rounded-xl bg-teal-50 border border-teal-200 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100 transition cursor-pointer"
                >
                  সবগুলো দেখুন ({filteredMedicines.length})
                </button>
              )}
            </div>

            {loading ? (
              <div className="py-20 text-center text-slate-400">
                <div className="mx-auto h-9 w-9 animate-spin rounded-full border-3 border-teal-600 border-t-transparent mb-3" />
                <p className="text-sm font-bold text-slate-600">
                  মেডিসিন ডাটাবেজ লোড হচ্ছে...
                </p>
              </div>
            ) : displayedMedicines.length === 0 ? (
              <div className="py-16 text-center text-slate-400 space-y-2">
                <FaBoxes className="mx-auto text-4xl text-slate-300 mb-2" />
                <h3 className="text-base font-bold text-slate-800">
                  কোনো ঔষধ মেলেনি!
                </h3>
                <p className="text-xs text-slate-400">
                  অন্য কোনো নাম বা কোম্পানি দিয়ে সার্চ করুন।
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-100 max-h-[750px] overflow-y-auto">
                  {displayedMedicines.map((med, idx) => {
                    const currentStock = Number(med.stock) || 0;
                    const isZeroStock = currentStock <= 0;
                    const mrpPrice = Number(
                      med.mrpePrice || med.sellingPrice || 0,
                    );
                    const isUpdating = updatingId === med._id;
                    const isJustUpdated = lastUpdatedId === med._id;
                    const isRecent7d =
                      recentRestockedIdSet.has(med._id) ||
                      getCreatedTimestamp(med) >= cutoffMs;
                    const currentAddAmount = getAddAmount(med._id);

                    return (
                      <div
                        key={med._id || `stock-item-${idx}`}
                        className={`p-4 transition flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-teal-50/20 ${
                          isJustUpdated
                            ? "bg-emerald-50/80 ring-2 ring-emerald-500 shadow-md font-semibold"
                            : ""
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-slate-50 border border-slate-200 p-1 flex items-center justify-center">
                            <img
                              src={med.image || DEFAULT_MED_IMG}
                              alt={med.medicineName}
                              loading="lazy"
                              className="h-full w-full object-contain"
                              onError={(e) => {
                                if (!e.currentTarget.dataset.fallback) {
                                  e.currentTarget.dataset.fallback = "1";
                                  e.currentTarget.src = DEFAULT_MED_IMG;
                                }
                              }}
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-sm font-black text-slate-900 leading-tight">
                                {med.medicineName}
                              </h3>
                              <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                {med.company || "Square"}
                              </span>
                              {med.dosageForm && (
                                <span className="rounded bg-teal-50 px-1.5 py-0.5 text-[9px] font-bold text-teal-800">
                                  {med.dosageForm} {med.strength || ""}
                                </span>
                              )}
                              {isRecent7d && (
                                <span className="rounded-md bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 text-[9px] font-extrabold text-indigo-700">
                                  7d Added
                                </span>
                              )}
                              {isJustUpdated && (
                                <span className="rounded-md bg-emerald-600 px-2 py-0.5 text-[9px] font-black uppercase text-white animate-pulse">
                                  ✓ Updated
                                </span>
                              )}
                            </div>

                            <div className="mt-1 flex items-center gap-3 text-xs flex-wrap">
                              <span className="text-slate-400 text-[11px] truncate max-w-[170px]">
                                {med.genericName || "Certified formulation"}
                              </span>
                              <span className="text-slate-300">•</span>
                              <span className="font-mono text-emerald-700 font-bold tabular-nums">
                                MRP: ৳{mrpPrice.toFixed(2)}
                              </span>
                            </div>

                            <div className="mt-1.5 flex items-center gap-2 text-xs">
                              <span className="text-slate-500 font-bold">
                                বর্তমান স্টক:
                              </span>
                              <span
                                className={`rounded-lg px-2 py-0.5 text-xs font-black font-mono tabular-nums ${
                                  isZeroStock
                                    ? "bg-rose-100 text-rose-800 border border-rose-200"
                                    : currentStock <= 2
                                      ? "bg-amber-100 text-amber-800 border border-amber-200"
                                      : "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                }`}
                              >
                                {currentStock} টি
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleAddStock(med, 1)}
                              className="flex items-center gap-1 rounded-xl bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-slate-700 border border-slate-200 px-2.5 py-2 text-xs font-bold transition active:scale-95 cursor-pointer"
                            >
                              <FaPlus className="text-[9px]" />
                              <span>+১ টি</span>
                            </button>

                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleAddStock(med, 5)}
                              className="flex items-center gap-1 rounded-xl bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-slate-700 border border-slate-200 px-2.5 py-2 text-xs font-bold transition active:scale-95 cursor-pointer"
                            >
                              +৫
                            </button>

                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleAddStock(med, 10)}
                              className="flex items-center gap-1 rounded-xl bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-slate-700 border border-slate-200 px-2.5 py-2 text-xs font-bold transition active:scale-95 cursor-pointer"
                            >
                              +১০
                            </button>
                          </div>

                          <div className="flex items-center rounded-xl border border-slate-300 bg-white shadow-xs overflow-hidden focus-within:ring-2 focus-within:ring-teal-500/30 focus-within:border-teal-500 transition">
                            <input
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              placeholder="সংখ্যা"
                              value={currentAddAmount}
                              onChange={(e) =>
                                setAddAmount(med._id, e.target.value)
                              }
                              className="w-16 text-center text-xs font-mono font-bold text-slate-900 py-2 focus:outline-none bg-slate-50 focus:bg-white placeholder:text-slate-400 placeholder:font-normal"
                            />

                            <button
                              type="button"
                              disabled={isUpdating}
                              onClick={() => handleAddStock(med)}
                              className="flex items-center gap-1 bg-[#00897b] hover:bg-[#00796b] text-white px-3 py-2 text-xs font-black transition active:scale-95 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                            >
                              <FaTruckLoading className="text-xs" />
                              <span>
                                {isUpdating ? "পাঠাচ্ছে..." : "স্টক পাঠান"}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {filteredMedicines.length > displayedMedicines.length && (
                  <div className="border-t border-slate-100 bg-slate-50 p-3 text-center">
                    <button
                      type="button"
                      onClick={() => setShowAllProducts(true)}
                      className="rounded-xl bg-[#00897b] hover:bg-[#00796b] px-5 py-2 text-xs font-black text-white shadow-xs transition cursor-pointer"
                    >
                      বাকি আরও{" "}
                      {filteredMedicines.length - displayedMedicines.length} টি
                      ওষুধ দেখুন (মোট {filteredMedicines.length} টি)
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* ডান পাশ: ৭ দিনের স্টক ও প্রোডাক্ট অ্যাড হিস্ট্রি */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-3xl bg-white p-5 shadow-sm border border-slate-200 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-teal-100 text-teal-800 font-black text-xs">
                    <FaHistory />
                  </span>
                  <div>
                    <h3 className="text-sm font-black text-slate-900">
                      ৭ দিনের অ্যাড হিস্ট্রি
                    </h3>
                    <p className="text-[10px] font-semibold text-slate-400">
                      গত ৭ দিনের সকল স্টক ও নতুন ওষুধের রেকর্ড
                    </p>
                  </div>
                </div>

                {historyTab === "dispatch" &&
                  historySummary.entries.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearHistory}
                      className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      মুছুন
                    </button>
                  )}
              </div>

              {/* ৭ দিনের ট্যাব সুইচার */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setHistoryTab("dispatch")}
                  className={`rounded-lg py-1.5 px-2 transition cursor-pointer ${
                    historyTab === "dispatch"
                      ? "bg-white text-teal-800 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  স্টক অ্যাড ({historySummary.totalCount})
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryTab("new-added")}
                  className={`rounded-lg py-1.5 px-2 transition cursor-pointer ${
                    historyTab === "new-added"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  নতুন প্রোডাক্ট ({recentAddedMedicines.length})
                </button>
              </div>

              {/* ট্যাব ১: ৭ দিনের স্টক পাঠানোর হিস্ট্রি */}
              {historyTab === "dispatch" ? (
                historySummary.entries.length === 0 ? (
                  <div className="py-8 text-center text-slate-400">
                    <FaTruckLoading className="mx-auto text-3xl text-slate-300 mb-2" />
                    <p className="text-xs font-bold text-slate-600">
                      গত ৭ দিনে কোনো স্টক পাঠানো হয়নি
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      বাম পাশ থেকে যে কোনো ওষুধে স্টক যোগ করলে ৭ দিন পর্যন্ত
                      তারিখসহ হিস্ট্রি এখানে জমা থাকবে।
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                    {historySummary.entries.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-2xl border border-teal-100 bg-teal-50/40 p-3 text-xs space-y-1 transition hover:bg-teal-50/80"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-slate-900 truncate">
                            {item.medicineName}
                          </span>
                          <span className="shrink-0 rounded bg-white border border-slate-200 px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-slate-500">
                            {item.date ? `${item.date}, ` : ""}
                            {item.time}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500 truncate max-w-[110px]">
                            {item.company}
                          </span>
                          <div className="flex items-center gap-1.5 font-bold tabular-nums">
                            <span className="text-slate-500">
                              {item.oldStock}
                            </span>
                            <span className="text-teal-600">➔</span>
                            <span className="text-emerald-700 font-black">
                              {item.newStock} টি
                            </span>
                            <span className="rounded bg-emerald-600 text-white px-1.5 py-0.2 text-[9px] font-black">
                              +{item.addedAmount}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : /* ট্যাব ২: গত ৭ দিনে ডাটাবেজে নতুন যোগ হওয়া প্রোডাক্ট */
              recentAddedMedicines.length === 0 ? (
                <div className="py-8 text-center text-slate-400">
                  <FaCapsules className="mx-auto text-3xl text-slate-300 mb-2" />
                  <p className="text-xs font-bold text-slate-600">
                    গত ৭ দিনে কোনো নতুন প্রোডাক্ট যোগ হয়নি
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                  {recentAddedMedicines.map((med, i) => {
                    const addedDate = new Date(getCreatedTimestamp(med));
                    return (
                      <div
                        key={med._id || `recent-added-${i}`}
                        className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-black text-slate-900 truncate">
                            {med.medicineName}
                          </span>
                          <span className="shrink-0 rounded bg-white border border-indigo-200 px-1.5 py-0.5 text-[9.5px] font-bold text-indigo-700">
                            {addedDate.toLocaleDateString("bn-BD", {
                              day: "numeric",
                              month: "short",
                            })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-slate-500">
                            {med.company || "Pharmacy"}
                          </span>
                          <span className="font-bold text-emerald-700 tabular-nums">
                            স্টক: {Number(med.stock) || 0} টি
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* কুইক অ্যাকশন বাটনসমূহ */}
              <div className="pt-2 border-t border-slate-100 space-y-2">
                {onNavigateToStore && (
                  <button
                    type="button"
                    onClick={onNavigateToStore}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white py-2.5 text-xs font-black transition active:scale-95 shadow-md cursor-pointer"
                  >
                    <span>💊 AllMedicine পেজে গিয়ে স্টক যাচাই করুন</span>
                  </button>
                )}

                {onNavigateToAdd && (
                  <button
                    type="button"
                    onClick={onNavigateToAdd}
                    className="w-full flex items-center justify-center gap-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 py-2.5 text-xs font-bold transition cursor-pointer"
                  >
                    <FaPlus className="text-[10px]" />
                    <span>নতুন ওষুধ যোগ করুন (Add Medicine)</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
