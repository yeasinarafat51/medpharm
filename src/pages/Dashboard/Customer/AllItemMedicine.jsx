import { useEffect, useRef, useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import axios from "axios";
import Swal from "sweetalert2";
import {
  FaMinus,
  FaPlus,
  FaSearch,
  FaCapsules,
  FaBuilding,
  FaChevronDown,
  FaRegHeart,
  FaHeart,
  FaTimes,
  FaLightbulb,
  FaBan,
} from "react-icons/fa";

import useAuth from "../../../hooks/useAuth";
import useCart from "../../../hooks/useCart";
import medisin from "../../../imges/medpharm_pharmacy.jpg";

// =====================================================
// SPELLING MISTAKE & FUZZY SEARCH HELPER FUNCTIONS
// =====================================================
const normalizeText = (str = "") =>
  String(str)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const phoneticNormalize = (str = "") =>
  normalizeText(str)
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/qu/g, "kw")
    .replace(/q/g, "k")
    .replace(/x/g, "ks")
    .replace(/z/g, "s")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/([a-z])\1+/g, "$1")
    .replace(/\s+/g, "");

// Levenshtein Edit Distance
const getEditDistance = (a = "", b = "") => {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
    }
  }
  return dp[m][n];
};

// Token Similarity (0 to 1)
const getTokenSimilarity = (queryToken, targetToken) => {
  if (!queryToken || !targetToken) return 0;
  if (targetToken === queryToken) return 1;
  if (targetToken.startsWith(queryToken)) return 0.92;
  if (targetToken.includes(queryToken)) return 0.85;

  const maxLen = Math.max(queryToken.length, targetToken.length);
  const dist = getEditDistance(queryToken, targetToken);
  const ratio = 1 - dist / maxLen;

  const prefixLen = Math.min(3, queryToken.length, targetToken.length);
  const prefixBonus =
    prefixLen >= 2 &&
    queryToken.slice(0, prefixLen) === targetToken.slice(0, prefixLen)
      ? 0.08
      : 0;

  return Math.min(1, ratio + prefixBonus);
};

// Bigram (Dice) Similarity
const getBigramSimilarity = (a = "", b = "") => {
  const s1 = a.replace(/\s+/g, "");
  const s2 = b.replace(/\s+/g, "");
  if (s1.length < 2 || s2.length < 2) return 0;

  const map = new Map();
  for (let i = 0; i < s1.length - 1; i++) {
    const bg = s1.slice(i, i + 2);
    map.set(bg, (map.get(bg) || 0) + 1);
  }

  let matches = 0;
  for (let i = 0; i < s2.length - 1; i++) {
    const bg = s2.slice(i, i + 2);
    const count = map.get(bg) || 0;
    if (count > 0) {
      matches++;
      map.set(bg, count - 1);
    }
  }
  return (2 * matches) / (s1.length + s2.length - 2);
};

// ওষুধের সাথে সার্চ কোয়েরির মিলের স্কোর
const scoreMedicineMatch = (medicine, rawQuery) => {
  const qNorm = normalizeText(rawQuery);
  if (!qNorm) return { score: 0, matchType: "none" };

  const qPhonetic = phoneticNormalize(rawQuery);
  const qTokens = qNorm.split(" ").filter(Boolean);

  const nameNorm = normalizeText(medicine.medicineName || "");
  const genericNorm = normalizeText(medicine.genericName || "");
  const companyNorm = normalizeText(medicine.company || "");

  const namePhonetic = phoneticNormalize(medicine.medicineName || "");
  const genericPhonetic = phoneticNormalize(medicine.genericName || "");

  // ১. হুবহু / Direct Substring Match
  if (nameNorm === qNorm) return { score: 1.0, matchType: "exact" };
  if (nameNorm.startsWith(qNorm)) return { score: 0.96, matchType: "exact" };
  if (nameNorm.includes(qNorm)) return { score: 0.9, matchType: "exact" };
  if (genericNorm && genericNorm.includes(qNorm)) {
    return { score: 0.86, matchType: "exact" };
  }

  // ২. Phonetic Match (যেমন: seklo -> Seclo, nappa -> Napa)
  if (qPhonetic.length >= 2) {
    if (namePhonetic === qPhonetic) {
      return { score: 0.84, matchType: "fuzzy" };
    }
    if (namePhonetic.startsWith(qPhonetic)) {
      return { score: 0.8, matchType: "fuzzy" };
    }
    if (namePhonetic.includes(qPhonetic)) {
      return { score: 0.76, matchType: "fuzzy" };
    }
    if (genericPhonetic && genericPhonetic.includes(qPhonetic)) {
      return { score: 0.72, matchType: "fuzzy" };
    }
  }

  // ৩. Token-by-Token Edit Distance + Bigram Match
  const targetTokens = [
    ...nameNorm.split(" "),
    ...genericNorm.split(" "),
  ].filter(Boolean);

  let totalBestScore = 0;
  for (const qt of qTokens) {
    const qp = phoneticNormalize(qt);
    let bestForToken = 0;

    for (const tt of targetTokens) {
      const tp = phoneticNormalize(tt);
      const rawSim = getTokenSimilarity(qt, tt);
      const phoSim = qp && tp ? getTokenSimilarity(qp, tp) : 0;
      const biSim = getBigramSimilarity(qt, tt);
      const combined = Math.max(rawSim, phoSim * 0.95, biSim * 0.9);
      if (combined > bestForToken) bestForToken = combined;
    }
    totalBestScore += bestForToken;
  }

  const avgTokenScore = totalBestScore / Math.max(1, qTokens.length);
  const fullBigram = getBigramSimilarity(qNorm, nameNorm);
  const fullPhoneticDist =
    qPhonetic.length >= 3 && namePhonetic.length >= 3
      ? 1 -
        getEditDistance(
          qPhonetic,
          namePhonetic.slice(0, qPhonetic.length + 2),
        ) /
          Math.max(
            qPhonetic.length,
            Math.min(namePhonetic.length, qPhonetic.length + 2),
          )
      : 0;

  const finalFuzzyScore = Math.max(
    avgTokenScore,
    fullBigram,
    fullPhoneticDist * 0.9,
  );

  if (companyNorm && companyNorm.includes(qNorm)) {
    return { score: Math.max(0.65, finalFuzzyScore), matchType: "fuzzy" };
  }

  if (finalFuzzyScore >= 0.55) {
    return { score: finalFuzzyScore, matchType: "fuzzy" };
  }

  return { score: 0, matchType: "none" };
};

function AllItemMedicine() {
  const { user } = useAuth();
  const { addToCart, cart, updateQuantity, removeFromCart } = useCart();
  const [searchParams, setSearchParams] = useSearchParams();

  // =====================================================
  // API URL
  // =====================================================
  const API_URL = (
    import.meta.env.VITE_API_URL || "https://medpharm-server-3.onrender.com"
  ).trim();

  // =====================================================
  // STATES
  // =====================================================
  const [medicines, setMedicines] = useState([]);
  const [allCatalog, setAllCatalog] = useState([]);
  const [loading, setLoading] = useState(true);
  const [companyLoading, setCompanyLoading] = useState(false);
  const [search, setSearch] = useState(() => searchParams.get("search") || "");
  const [selectedCompany, setSelectedCompany] = useState("");

  // প্রতিটি প্রোডাক্টের কার্ট কোয়ান্টিটি ট্র্যাক করার স্টেট
  const [cartQuantities, setCartQuantities] = useState({});
  const [wishlist, setWishlist] = useState({});

  // প্রথমে ১২টি প্রোডাক্ট দেখানোর লিমিট (সার্চ থাকলে ২৪টি)
  const [visibleLimit, setVisibleLimit] = useState(() =>
    searchParams.get("search") ? 24 : 12,
  );
  const cancelSourceRef = useRef(null);

  // =====================================================
  // COMPANIES
  // =====================================================
  const companies = [
    { name: "All Medicines", value: "" },
    { name: "Square", value: "Square" },
    { name: "Unimed Unihealth", value: "Unimed Unihealth" },
    { name: "Aci", value: "Aci" },
    { name: "Opsonin", value: "Opsonin" },
    { name: "SKF", value: "SKF" },
    { name: "Radiant", value: "Radiant" },
    { name: "Aristopharma", value: "Aristopharma" },
    { name: "Popular", value: "Popular" },
    { name: "Ibn-Sina", value: "Ibnsina" },
  ];

  // =====================================================
  // URL ?search= প্যারামিটারের সাথে সিঙ্ক (Navbar থেকে সার্চ করলে অটো ফিল্টার হবে)
  // =====================================================
  useEffect(() => {
    const q = searchParams.get("search") || "";
    setSearch(q);
    setVisibleLimit(q.trim() ? 24 : 12);
  }, [searchParams]);

  // =====================================================
  // LOAD MEDICINES
  // =====================================================
  const loadMedicine = async (
    companyValue = selectedCompany,
    isFirstLoad = false,
  ) => {
    if (cancelSourceRef.current) {
      cancelSourceRef.current.cancel();
    }

    const source = axios.CancelToken.source();
    cancelSourceRef.current = source;

    try {
      if (isFirstLoad) {
        setLoading(true);
      } else {
        setCompanyLoading(true);
      }

      const res = await axios.get(`${API_URL}/api/medicines`, {
        params: {
          company: companyValue,
          sort: "asc",
        },
        timeout: 30000,
        cancelToken: source.token,
      });

      let medicineData = [];
      if (Array.isArray(res.data?.medicines)) {
        medicineData = res.data.medicines;
      } else if (Array.isArray(res.data)) {
        medicineData = res.data;
      }

      setMedicines(medicineData);
      if (!companyValue) {
        setAllCatalog(medicineData);
      }
      setVisibleLimit((searchParams.get("search") || "").trim() ? 24 : 12);
    } catch (error) {
      if (axios.isCancel(error)) return;

      console.error("Medicine Load Error:", error);
      setMedicines([]);

      Swal.fire({
        icon: "error",
        title: "Failed to Load Medicines",
        text:
          error?.response?.data?.message ||
          error?.message ||
          "Unable to load medicines.",
      });
    } finally {
      if (isFirstLoad) {
        setLoading(false);
      }
      setCompanyLoading(false);
    }
  };

  // =====================================================
  // SYNC CART QUANTITIES
  // =====================================================
  useEffect(() => {
    if (Array.isArray(cart) && cart.length > 0) {
      const qMap = {};
      cart.forEach((item) => {
        if (item?._id) {
          qMap[item._id] = item.quantity || 1;
        }
      });
      setCartQuantities((prev) => ({ ...prev, ...qMap }));
    }
  }, [cart]);

  // =====================================================
  // INITIAL LOAD
  // =====================================================
  useEffect(() => {
    loadMedicine("", true);

    return () => {
      if (cancelSourceRef.current) {
        cancelSourceRef.current.cancel();
      }
    };
  }, []);

  // =====================================================
  // FILTERS & WISHLIST
  // =====================================================
  const handleCompanyChange = (company) => {
    setSelectedCompany(company);
    loadMedicine(company, false);
  };

  const handleSearch = (e) => {
    const val = e.target.value;
    setSearch(val);
    setVisibleLimit(24);
    if (!val.trim() && searchParams.get("search")) {
      setSearchParams({});
    }
  };

  const handleClearSearch = () => {
    setSearch("");
    setVisibleLimit(12);
    if (searchParams.get("search")) {
      setSearchParams({});
    }
  };

  const handleSelectReference = (refName) => {
    setSearch(refName);
    setVisibleLimit(24);
    setSearchParams({ search: refName });
  };

  const toggleWishlist = (medicineId) => {
    setWishlist((prev) => ({
      ...prev,
      [medicineId]: !prev[medicineId],
    }));
  };

  const getCartQuantity = (medicine) => {
    return cartQuantities[medicine._id] || 0;
  };

  const checkIsStockOut = (medicine) => {
    const stock = Number(medicine?.stock) || 0;
    return Boolean(medicine?.isStockOut) || stock <= 0;
  };

  // =====================================================
  // কোয়ান্টিটি বাড়ানো ও কমানোর হ্যান্ডলারসমূহ
  // =====================================================
  const handleAddToCart = (medicine) => {
    if (!user) {
      Swal.fire({
        icon: "warning",
        title: "Please Login First",
        text: "You need to login before adding medicine to cart.",
        confirmButtonText: "Login",
      });
      return;
    }

    if (checkIsStockOut(medicine)) {
      Swal.fire({
        icon: "error",
        title: "Stock Out",
        text: "This medicine is currently out of stock.",
      });
      return;
    }

    setCartQuantities((prev) => ({
      ...prev,
      [medicine._id]: 1,
    }));

    if (typeof addToCart === "function") {
      addToCart({
        ...medicine,
        quantity: 1,
      });
    }

    Swal.fire({
      icon: "success",
      title: "Added To Cart",
      text: `${medicine.medicineName || "Medicine"} added to cart.`,
      timer: 800,
      showConfirmButton: false,
    });
  };

  const handleIncrease = (medicine, e) => {
    e?.stopPropagation?.();
    const stock = Number(medicine.stock) || 0;
    const currentQty = cartQuantities[medicine._id] || 1;

    if (checkIsStockOut(medicine)) {
      Swal.fire({
        icon: "error",
        title: "Stock Out",
        text: "This medicine is currently out of stock.",
      });
      return;
    }

    if (stock > 0 && currentQty >= stock) {
      Swal.fire({
        icon: "warning",
        title: "Max Stock Reached",
        text: `Only ${stock} items available in stock.`,
        timer: 1200,
        showConfirmButton: false,
      });
      return;
    }

    const newQty = currentQty + 1;
    setCartQuantities((prev) => ({
      ...prev,
      [medicine._id]: newQty,
    }));

    if (typeof updateQuantity === "function") {
      updateQuantity(medicine._id, newQty);
    } else if (typeof addToCart === "function") {
      addToCart({
        ...medicine,
        quantity: 1,
      });
    }
  };

  const handleDecrease = (medicine, e) => {
    e?.stopPropagation?.();
    const currentQty = cartQuantities[medicine._id] || 1;

    if (currentQty > 1) {
      const newQty = currentQty - 1;
      setCartQuantities((prev) => ({
        ...prev,
        [medicine._id]: newQty,
      }));

      if (typeof updateQuantity === "function") {
        updateQuantity(medicine._id, newQty);
      }
    } else {
      setCartQuantities((prev) => {
        const next = { ...prev };
        delete next[medicine._id];
        return next;
      });

      if (typeof removeFromCart === "function") {
        removeFromCart(medicine._id);
      }

      Swal.fire({
        icon: "info",
        title: "Removed from Cart",
        text: `${medicine.medicineName || "Item"} removed from cart.`,
        timer: 800,
        showConfirmButton: false,
      });
    }
  };

  // =====================================================
  // CORE FILTER + SEARCH + SPELLING REFERENCE LOGIC
  // =====================================================
  const {
    filteredMedicines,
    isSearching,
    hasExactMatch,
    referenceSuggestions,
    isCrossCompanyFallback,
  } = useMemo(() => {
    const trimmedQuery = search.trim();

    // ১. সার্চ না করলে শুধুমাত্র In-Stock ওষুধ দেখাবে (Stock Out হাইড থাকবে)
    if (!trimmedQuery) {
      const onlyInStock = medicines.filter((m) => !checkIsStockOut(m));
      return {
        filteredMedicines: onlyInStock,
        isSearching: false,
        hasExactMatch: true,
        referenceSuggestions: [],
        isCrossCompanyFallback: false,
      };
    }

    // ২. সার্চ করলে In-Stock ও Stock-Out দুটোই দেখাবে (ভুল বানানসহ)
    const runSearchOnPool = (pool) => {
      const scored = [];
      for (const med of pool) {
        const { score, matchType } = scoreMedicineMatch(med, trimmedQuery);
        if (score > 0) {
          scored.push({ med, score, matchType });
        }
      }

      scored.sort((a, b) => {
        if (Math.abs(b.score - a.score) > 0.03) {
          return b.score - a.score;
        }
        const aOut = checkIsStockOut(a.med) ? 1 : 0;
        const bOut = checkIsStockOut(b.med) ? 1 : 0;
        if (aOut !== bOut) return aOut - bOut;

        return (a.med.medicineName || "").localeCompare(
          b.med.medicineName || "",
        );
      });

      return scored;
    };

    let scoredResults = runSearchOnPool(medicines);
    let crossCompany = false;

    if (
      scoredResults.length === 0 &&
      selectedCompany &&
      allCatalog.length > 0
    ) {
      scoredResults = runSearchOnPool(allCatalog);
      if (scoredResults.length > 0) {
        crossCompany = true;
      }
    }

    const exactFound = scoredResults.some((item) => item.matchType === "exact");

    const seenNames = new Set();
    const suggestions = [];
    for (const item of scoredResults) {
      const name = item.med.medicineName?.trim();
      if (name && !seenNames.has(name.toLowerCase())) {
        seenNames.add(name.toLowerCase());
        suggestions.push({
          name,
          isStockOut: checkIsStockOut(item.med),
          matchType: item.matchType,
        });
      }
      if (suggestions.length >= 5) break;
    }

    return {
      filteredMedicines: scoredResults.map((item) => item.med),
      isSearching: true,
      hasExactMatch: exactFound,
      referenceSuggestions: suggestions,
      isCrossCompanyFallback: crossCompany,
    };
  }, [medicines, allCatalog, search, selectedCompany]);

  const handleSeeMore = () => {
    setVisibleLimit(filteredMedicines.length);
  };

  const displayedMedicines = filteredMedicines.slice(0, visibleLimit);

  if (loading) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-slate-50">
        <div className="text-center">
          <div className="mx-auto h-12 w-12 animate-spin rounded-full border-4 border-slate-200 border-t-[#00897b]" />
          <h2 className="mt-4 text-lg font-bold text-slate-700">
            Loading Medicines...
          </h2>
          <p className="mt-1 text-sm text-slate-400">Please wait a moment</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f9fa]">
      <div className="mx-auto max-w-7xl px-2 py-4 sm:px-4 lg:px-6">
        {/* HEADER & SEARCH */}
        <div className="mb-4">
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#00897b] text-white shadow-md">
                <FaCapsules className="text-base" />
              </div>
              <div>
                <h1 className="text-xl font-black tracking-tight text-slate-800 sm:text-2xl">
                  Medicines
                </h1>
                <p className="text-[11px] text-slate-500 sm:text-xs">
                  Find genuine medicines from top pharmaceutical companies.
                </p>
              </div>
            </div>

            <div className="relative w-full md:w-80">
              <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
              <input
                type="text"
                value={search}
                onChange={handleSearch}
                placeholder="Search medicine (e.g. Napa, Seclo)..."
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-9 text-xs text-slate-700 shadow-sm outline-none transition focus:border-[#00897b] focus:ring-2 focus:ring-teal-100 sm:text-sm"
              />
              {companyLoading ? (
                <div className="absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-slate-200 border-t-[#00897b]" />
              ) : (
                search && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    title="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                  >
                    <FaTimes className="text-xs" />
                  </button>
                )
              )}
            </div>
          </div>
        </div>

        {/* COMPANIES */}
        <div className="mb-4 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm sm:p-3">
          <div className="mb-2 flex items-center gap-1.5">
            <FaBuilding className="text-[#00897b] text-xs" />
            <h2 className="text-xs font-bold text-slate-700">Companies</h2>
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {companies.map((company) => {
              const active = selectedCompany === company.value;
              return (
                <button
                  key={company.value || "all"}
                  type="button"
                  onClick={() => handleCompanyChange(company.value)}
                  className={`shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-bold transition-all duration-200 sm:px-4 sm:py-2 sm:text-xs ${
                    active
                      ? "bg-[#00897b] text-white shadow-sm"
                      : "border border-slate-200 bg-slate-50 text-slate-600 hover:border-teal-300 hover:bg-teal-50 hover:text-[#00897b]"
                  }`}
                >
                  {company.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* SPELLING REFERENCE / DID YOU MEAN BANNER */}
        {isSearching && referenceSuggestions.length > 0 && (
          <div
            className={`mb-4 rounded-xl border p-3 shadow-xs ${
              hasExactMatch
                ? "border-teal-200 bg-teal-50/70"
                : "border-amber-200 bg-amber-50/80"
            }`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                <FaLightbulb
                  className={
                    hasExactMatch ? "text-[#00897b]" : "text-amber-500"
                  }
                />
                {hasExactMatch ? (
                  <span>Quick References:</span>
                ) : (
                  <span>
                    &quot;{search.trim()}&quot; এর হুবহু মিল পাওয়া যায়নি — আপনি
                    কি এগুলো খুঁজছেন (Reference)?
                  </span>
                )}
              </div>

              {isCrossCompanyFallback && (
                <span className="rounded bg-amber-200/70 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                  সব কোম্পানি থেকে রেফারেন্স দেখানো হচ্ছে
                </span>
              )}
            </div>

            <div className="mt-2 flex flex-wrap gap-1.5">
              {referenceSuggestions.map((sug) => (
                <button
                  key={sug.name}
                  type="button"
                  onClick={() => handleSelectReference(sug.name)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 shadow-2xs transition hover:border-[#00897b] hover:text-[#00897b]"
                >
                  <span>{sug.name}</span>
                  {sug.isStockOut && (
                    <span className="rounded bg-red-100 px-1 py-0.5 text-[9px] font-extrabold text-red-600">
                      Stock Out
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* EMPTY STATE */}
        {displayedMedicines.length === 0 && (
          <div className="my-8 rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <FaCapsules className="mx-auto text-3xl text-teal-600 mb-2" />
            <h3 className="text-sm font-bold text-slate-700">
              {isSearching
                ? `"${search.trim()}" নামে কোনো ওষুধ পাওয়া যায়নি`
                : "No in-stock medicines found"}
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              {isSearching
                ? "দয়া করে অন্য নাম বা কাছাকাছি বানান লিখে চেষ্টা করুন।"
                : "Currently all medicines in this criteria are out of stock. They will appear as soon as restocked."}
            </p>
            {isSearching && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="mt-4 rounded-lg bg-[#00897b] px-4 py-2 text-xs font-bold text-white hover:bg-[#00796b]"
              >
                সব ওষুধ দেখুন
              </button>
            )}
          </div>
        )}

        {/* MOBILE 3-COLUMN GRID */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:hidden">
          {displayedMedicines.map((medicine) => {
            const stock = Number(medicine.stock) || 0;
            const isOut = checkIsStockOut(medicine);
            const sellingPrice = Number(medicine.sellingPrice) || 0;
            const mrpPrice = Number(medicine.mrpePrice) || 0;
            const discount =
              Number(medicine.bikriPercent) ||
              (mrpPrice > sellingPrice && mrpPrice > 0
                ? Math.round(((mrpPrice - sellingPrice) / mrpPrice) * 100)
                : 0);

            const currentQty = getCartQuantity(medicine);
            const isWish = !!wishlist[medicine._id];

            return (
              <div
                key={medicine._id}
                className={`flex flex-col justify-between overflow-hidden rounded-xl border p-2 shadow-[0_1px_3px_rgba(0,0,0,0.05)] transition hover:shadow-md ${
                  isOut
                    ? "border-red-200 bg-red-50/30"
                    : "border-slate-200/90 bg-white"
                }`}
              >
                <div>
                  <div className="relative mb-1 flex h-5 items-center justify-between">
                    {isOut ? (
                      <span className="rounded bg-red-600 px-1.5 py-0.5 text-[8px] font-extrabold text-white">
                        Stock Out
                      </span>
                    ) : discount > 0 ? (
                      <span className="rounded bg-[#22c55e] px-1.5 py-0.5 text-[8px] font-extrabold text-white">
                        {discount}% OFF
                      </span>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      onClick={() => toggleWishlist(medicine._id)}
                      className="text-slate-400 hover:text-red-500 transition"
                    >
                      {isWish ? (
                        <FaHeart className="text-[11px] text-red-500" />
                      ) : (
                        <FaRegHeart className="text-[11px] text-teal-600/70" />
                      )}
                    </button>
                  </div>

                  <div className="relative mb-1.5 flex h-20 w-full items-center justify-center overflow-hidden rounded-lg bg-slate-50">
                    <img
                      src={medicine.image || medisin}
                      alt={medicine.medicineName || "Medicine"}
                      className={`h-full w-full object-contain p-1 transition-transform duration-300 hover:scale-105 ${
                        isOut ? "opacity-60 grayscale-[30%]" : ""
                      }`}
                      onError={(e) => {
                        e.currentTarget.src = medisin;
                      }}
                    />
                  </div>

                  <h3 className="line-clamp-2 min-h-[28px] text-[10px] font-bold leading-tight text-slate-800">
                    {medicine.medicineName || "Unknown Medicine"}
                  </h3>

                  <div className="mt-1 flex flex-wrap items-baseline gap-1">
                    <span className="text-[11px] font-black text-[#00897b]">
                      ৳{sellingPrice.toFixed(2)}
                    </span>
                    {mrpPrice > sellingPrice && (
                      <span className="text-[9px] text-slate-400 line-through">
                        ৳{mrpPrice.toFixed(0)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-2 w-full">
                  {isOut ? (
                    <button
                      type="button"
                      disabled
                      className="flex w-full cursor-not-allowed items-center justify-center gap-1 rounded-lg border border-red-200 bg-red-100 py-1.5 text-[10px] font-bold text-red-600"
                    >
                      <FaBan className="text-[9px]" />
                      <span>Stock Out</span>
                    </button>
                  ) : currentQty === 0 ? (
                    <button
                      type="button"
                      onClick={() => handleAddToCart(medicine)}
                      className="w-full rounded-lg bg-[#00897b] py-1.5 text-[10px] font-bold text-white shadow-xs transition hover:bg-[#00796b] active:scale-95"
                    >
                      Add to Cart
                    </button>
                  ) : (
                    <div className="flex h-7 w-full items-center justify-between rounded-lg border border-slate-300 bg-white shadow-2xs overflow-hidden">
                      <button
                        type="button"
                        onClick={(e) => handleDecrease(medicine, e)}
                        className="flex h-full w-7 items-center justify-center text-slate-600 hover:bg-slate-100 active:scale-90 transition font-bold"
                        title="Decrease"
                      >
                        <FaMinus className="text-[8px]" />
                      </button>

                      <span className="flex-1 text-center font-sans text-xs font-bold text-slate-800">
                        {currentQty}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => handleIncrease(medicine, e)}
                        disabled={stock > 0 && currentQty >= stock}
                        className="flex h-full w-7 items-center justify-center bg-[#00897b] text-white hover:bg-[#00796b] active:scale-90 transition disabled:opacity-50"
                        title="Increase"
                      >
                        <FaPlus className="text-[8px]" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* DESKTOP 4-COLUMN GRID */}
        <div className="hidden gap-5 lg:grid lg:grid-cols-4">
          {displayedMedicines.map((medicine) => {
            const stock = Number(medicine.stock) || 0;
            const isOut = checkIsStockOut(medicine);
            const sellingPrice = Number(medicine.sellingPrice) || 0;
            const mrpPrice = Number(medicine.mrpePrice) || 0;
            const discount =
              Number(medicine.bikriPercent) ||
              (mrpPrice > sellingPrice && mrpPrice > 0
                ? Math.round(((mrpPrice - sellingPrice) / mrpPrice) * 100)
                : 0);
            const currentQty = getCartQuantity(medicine);

            return (
              <div
                key={medicine._id}
                className={`overflow-hidden rounded-2xl border shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-xl flex flex-col justify-between ${
                  isOut
                    ? "border-red-200 bg-red-50/20"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div>
                  <div className="relative overflow-hidden bg-slate-50">
                    <img
                      src={medicine.image || medisin}
                      alt={medicine.medicineName || "Medicine"}
                      className={`h-52 w-full object-contain p-4 transition duration-500 hover:scale-110 ${
                        isOut ? "opacity-60 grayscale-[30%]" : ""
                      }`}
                      onError={(e) => {
                        e.currentTarget.src = medisin;
                      }}
                    />
                    <span className="absolute left-3 top-3 rounded-full bg-[#00897b] px-3 py-1 text-xs font-bold text-white">
                      {medicine.company || "Medicine"}
                    </span>

                    {isOut ? (
                      <span className="absolute right-3 top-3 rounded-full bg-red-600 px-3 py-1 text-xs font-black text-white shadow">
                        Stock Out
                      </span>
                    ) : (
                      discount > 0 && (
                        <span className="absolute right-3 top-3 rounded-full bg-[#22c55e] px-2.5 py-1 text-xs font-black text-white">
                          {discount}% OFF
                        </span>
                      )
                    )}
                  </div>

                  <div className="p-4">
                    <h2 className="line-clamp-1 text-base font-black text-slate-800">
                      {medicine.medicineName || "Unknown Medicine"}
                    </h2>
                    <div className="mt-3 rounded-xl bg-slate-50 p-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-slate-500">MRP</span>
                        <span className="text-xs text-slate-400 line-through">
                          ৳ {mrpPrice.toFixed(2)}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center justify-between border-t border-slate-200 pt-2">
                        <span className="text-sm font-bold text-slate-700">
                          Price
                        </span>
                        <span className="text-xl font-black text-[#00897b]">
                          ৳ {sellingPrice.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-4 pt-0">
                  {isOut ? (
                    <button
                      type="button"
                      disabled
                      className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-100 py-3 text-sm font-bold text-red-600"
                    >
                      <FaBan className="text-xs" />
                      <span>Stock Out</span>
                    </button>
                  ) : currentQty === 0 ? (
                    <button
                      type="button"
                      onClick={() => handleAddToCart(medicine)}
                      className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#00897b] py-3 text-sm font-bold text-white shadow-md transition hover:bg-[#00796b]"
                    >
                      <FaPlus className="text-xs" />
                      <span>Add To Cart</span>
                    </button>
                  ) : (
                    <div className="flex h-11 w-full items-center justify-between rounded-xl border border-slate-300 bg-white overflow-hidden shadow-xs">
                      <button
                        type="button"
                        onClick={(e) => handleDecrease(medicine, e)}
                        className="flex h-full w-12 items-center justify-center text-slate-600 hover:bg-slate-100 transition active:scale-95"
                      >
                        <FaMinus />
                      </button>
                      <span className="font-bold text-slate-800 text-base">
                        {currentQty}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleIncrease(medicine, e)}
                        disabled={stock > 0 && currentQty >= stock}
                        className="flex h-full w-12 items-center justify-center bg-[#00897b] text-white hover:bg-[#00796b] transition active:scale-95 disabled:opacity-50"
                      >
                        <FaPlus />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* SEE MORE */}
        {visibleLimit < filteredMedicines.length && (
          <div className="mt-8 flex flex-col items-center justify-center pb-6">
            <button
              type="button"
              onClick={handleSeeMore}
              className="group flex items-center gap-2 rounded-xl bg-[#00897b] px-6 py-2.5 text-xs font-bold text-white shadow-md shadow-teal-200 transition-all duration-300 hover:-translate-y-0.5 hover:bg-[#00796b] active:scale-95 sm:text-sm"
            >
              <span>See More</span>
              <FaChevronDown className="transition-transform duration-300 group-hover:translate-y-0.5 text-xs" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default AllItemMedicine;
