import { NavLink, useNavigate, useLocation } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import Swal from "sweetalert2";
import {
  FaBars,
  FaTimes,
  FaShoppingCart,
  FaHome,
  FaPills,
  FaClipboardList,
  FaUserCircle,
  FaSignOutAlt,
  FaTachometerAlt,
  FaSignInAlt,
  FaUserPlus,
  FaSearch,
  FaArrowRight,
} from "react-icons/fa";

import useAuth from "../../hooks/useAuth";
import useCart from "../../hooks/useCart";

const API_URL = (
  import.meta.env.VITE_API_URL || "https://medpharm-server-3.onrender.com"
).trim();

// লাইভ সার্চে বানান ভুলেও মিল খুঁজে পাওয়ার হেল্পার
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

const isSubsequence = (query, target) => {
  let i = 0;
  for (let j = 0; j < target.length && i < query.length; j++) {
    if (query[i] === target[j]) i++;
  }
  return i === query.length;
};

function Navbar() {
  const { user, logoutUser } = useAuth();
  const { cart } = useCart();
  const navigate = useNavigate();
  const location = useLocation();

  const [role, setRole] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

  // Search States
  const [searchTerm, setSearchTerm] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [catalog, setCatalog] = useState([]);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [catalogLoading, setCatalogLoading] = useState(false);

  const desktopSearchRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const mobileInputRef = useRef(null);

  // ==========================================
  // GET USER ROLE
  // ==========================================
  useEffect(() => {
    const getRole = async () => {
      if (!user?.email) {
        setRole("");
        return;
      }

      try {
        const res = await axios.get(
          `${API_URL}/api/users/email/${encodeURIComponent(user.email)}`,
        );

        if (res.data?.success && res.data?.user?.role) {
          setRole(res.data.user.role);
        }
      } catch (error) {
        if (error?.response?.status !== 404) {
          console.log("Role Load Error:", error);
        }
      }
    };

    getRole();
  }, [user]);

  // URL এ ?search=... থাকলে Navbar সার্চ ইনপুটের সাথে সিঙ্ক রাখা
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const urlSearch = params.get("search") || "";
    setSearchTerm(urlSearch);
    setShowDropdown(false);
  }, [location.pathname, location.search]);

  // বাইরে ক্লিক করলে সার্চ ড্রপডাউন বন্ধ করা
  useEffect(() => {
    const handleClickOutside = (e) => {
      const inDesktop = desktopSearchRef.current?.contains(e.target);
      const inMobile = mobileSearchRef.current?.contains(e.target);
      if (!inDesktop && !inMobile) {
        setShowDropdown(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // সার্চ ইনপুটে ক্লিক/টাইপ করলে একবার ওষুধের লিস্ট লোড করা
  const ensureCatalogLoaded = async () => {
    if (catalogLoaded || catalogLoading) return;
    try {
      setCatalogLoading(true);
      const res = await axios.get(`${API_URL}/api/medicines`, {
        params: { sort: "asc" },
        timeout: 20000,
      });
      const list = Array.isArray(res.data?.medicines)
        ? res.data.medicines
        : Array.isArray(res.data)
          ? res.data
          : [];
      setCatalog(list);
      setCatalogLoaded(true);
    } catch (err) {
      console.log("Navbar catalog fetch skipped:", err?.message);
    } finally {
      setCatalogLoading(false);
    }
  };

  // লাইভ সাজেশন ফিল্টারিং (সঠিক + ভুল বানান দুটোতেই কাজ করবে)
  const liveSuggestions = useMemo(() => {
    const q = normalizeText(searchTerm);
    if (!q || catalog.length === 0) return [];

    const qPho = phoneticNormalize(searchTerm);
    const scored = [];

    for (const med of catalog) {
      const nameNorm = normalizeText(med.medicineName || "");
      const genericNorm = normalizeText(med.genericName || "");
      const companyNorm = normalizeText(med.company || "");
      const namePho = phoneticNormalize(med.medicineName || "");

      let score = 0;
      if (nameNorm === q) score = 100;
      else if (nameNorm.startsWith(q)) score = 90;
      else if (nameNorm.includes(q)) score = 80;
      else if (genericNorm.includes(q)) score = 70;
      else if (qPho.length >= 2 && namePho.startsWith(qPho)) score = 65;
      else if (qPho.length >= 2 && namePho.includes(qPho)) score = 58;
      else if (qPho.length >= 3 && isSubsequence(qPho, namePho)) score = 45;
      else if (companyNorm.includes(q)) score = 35;

      if (score > 0) {
        scored.push({ med, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, 6).map((s) => s.med);
  }, [searchTerm, catalog]);

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchTerm(val);
    if (!catalogLoaded) ensureCatalogLoaded();
    setShowDropdown(val.trim().length > 0);
  };

  const submitSearch = (queryOverride) => {
    const finalQuery = (
      typeof queryOverride === "string" ? queryOverride : searchTerm
    ).trim();

    setShowDropdown(false);
    setMenuOpen(false);

    if (!finalQuery) {
      navigate("/allproduct");
      return;
    }

    navigate(`/allproduct?search=${encodeURIComponent(finalQuery)}`);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    submitSearch();
  };

  // ==========================================
  // LOGOUT
  // ==========================================
  const handleLogout = async () => {
    try {
      await logoutUser();

      Swal.fire({
        icon: "success",
        title: "Logout Successful",
        timer: 1500,
        showConfirmButton: false,
      });

      navigate("/login");
    } catch (error) {
      console.log("Logout Error:", error);
    }
  };

  // ==========================================
  // DESKTOP NAV LINK STYLE
  // ==========================================
  const navLinkClass = ({ isActive }) =>
    isActive
      ? "rounded-xl bg-emerald-50 px-3 py-2 text-sm font-bold text-emerald-700 transition whitespace-nowrap"
      : "rounded-xl px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 hover:text-emerald-600 transition whitespace-nowrap";

  // ==========================================
  // MOBILE BOTTOM TAB STYLE
  // ==========================================
  const bottomTabClass = ({ isActive }) =>
    `flex flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-bold transition ${
      isActive
        ? "text-emerald-600 scale-105"
        : "text-slate-500 hover:text-slate-800"
    }`;

  const closeMenu = () => {
    setMenuOpen(false);
  };

  // কমন লাইভ সার্চ ড্রপডাউন রেন্ডারার
  const renderSuggestionsDropdown = () => {
    if (!showDropdown || !searchTerm.trim()) return null;

    return (
      <div className="absolute left-0 right-0 top-[calc(100%+8px)] z-50 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xl ring-1 ring-slate-900/5">
        {catalogLoading ? (
          <div className="flex items-center justify-center gap-2 p-4 text-xs font-semibold text-slate-500">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-200 border-t-emerald-600" />
            <span>Searching medicines...</span>
          </div>
        ) : liveSuggestions.length > 0 ? (
          <>
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {liveSuggestions.map((med) => {
                const isOut =
                  Boolean(med.isStockOut) || (Number(med.stock) || 0) <= 0;
                const price = Number(med.sellingPrice) || 0;

                return (
                  <button
                    key={med._id}
                    type="button"
                    onClick={() => submitSearch(med.medicineName)}
                    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition hover:bg-emerald-50/70"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-100 bg-slate-50">
                        {med.image ? (
                          <img
                            src={med.image}
                            alt={med.medicineName}
                            className="h-full w-full object-contain p-0.5"
                          />
                        ) : (
                          <FaPills className="text-emerald-600 text-sm" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-extrabold text-slate-800">
                          {med.medicineName}
                        </p>
                        <p className="truncate text-[10px] font-medium text-slate-400">
                          {med.company || "Pharmacy Item"}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {isOut && (
                        <span className="rounded-md bg-red-100 px-1.5 py-0.5 text-[9px] font-extrabold text-red-600">
                          Stock Out
                        </span>
                      )}
                      <span className="text-xs font-black text-emerald-700">
                        ৳{price.toFixed(0)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => submitSearch()}
              className="flex w-full items-center justify-between bg-slate-50 px-3.5 py-2.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 transition border-t border-slate-100"
            >
              <span className="truncate">
                See all results for &quot;{searchTerm.trim()}&quot;
              </span>
              <FaArrowRight className="shrink-0 text-[10px]" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => submitSearch()}
            className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-semibold text-slate-600 hover:bg-emerald-50 transition"
          >
            <span>
              Search &quot;
              <strong className="text-emerald-700">{searchTerm.trim()}</strong>
              &quot; in Medicines
            </span>
            <FaArrowRight className="text-[10px] text-emerald-600" />
          </button>
        )}
      </div>
    );
  };

  return (
    <>
      {/* =====================================================
          STICKY PREMIUM APP HEADER (TOP BAR)
      ===================================================== */}
      <header className="sticky top-0 z-50 border-b border-slate-200/90 bg-white/95 backdrop-blur-md shadow-xs">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-3 py-2 md:px-6 md:py-2.5">
          {/* MOBILE LEFT: DRAWER BUTTON */}
          <div className="flex items-center gap-1.5 md:hidden">
            <button
              onClick={() => setMenuOpen(!menuOpen)}
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-lg text-slate-800 active:scale-95 transition"
              aria-label="Menu"
            >
              {menuOpen ? <FaTimes /> : <FaBars />}
            </button>
          </div>

          {/* =====================================================
              ✦ CORPORATE HIGH-END NOVACARE BRAND LOGO ✦
          ===================================================== */}
          <NavLink
            to="/"
            className="group flex items-center gap-2 md:gap-2.5 shrink-0 transition active:scale-98"
            onClick={closeMenu}
          >
            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-600 via-teal-700 to-slate-900 text-white shadow-sm ring-1 ring-emerald-400/30 md:h-10 md:w-10 group-hover:scale-105 group-hover:shadow-md transition-all duration-300">
              <svg
                viewBox="0 0 40 40"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="h-5 w-5 md:h-6 md:w-6"
                style={{ shapeRendering: "geometricPrecision" }}
              >
                <rect
                  x="16"
                  y="5"
                  width="8"
                  height="30"
                  rx="4"
                  fill="#ffffff"
                  fillOpacity="0.95"
                />
                <rect
                  x="5"
                  y="16"
                  width="30"
                  height="8"
                  rx="4"
                  fill="#ffffff"
                  fillOpacity="0.95"
                />
                <path
                  d="M 12 12 C 16 8, 24 8, 28 12 C 32 16, 32 24, 28 28 C 24 32, 16 32, 12 28"
                  stroke="#34d399"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  fill="none"
                  opacity="0.9"
                />
                <path
                  d="M 20 11 L 22.2 17.8 L 29 20 L 22.2 22.2 L 20 29 L 17.8 22.2 L 11 20 L 17.8 17.8 Z"
                  fill="#fbbf24"
                />
                <circle cx="20" cy="20" r="2" fill="#ffffff" />
              </svg>
            </div>

            <div className="flex flex-col justify-center leading-none">
              <div className="flex items-center gap-1">
                <span className="text-lg font-black tracking-tight text-slate-900 md:text-2xl">
                  Nova<span className="text-emerald-600">Care</span>
                </span>
                <span className="rounded bg-gradient-to-r from-emerald-500/15 to-teal-500/15 border border-emerald-500/30 px-1 py-0.2 text-[8px] font-black uppercase tracking-wider text-emerald-800">
                  PRO
                </span>
              </div>
              <span className="hidden sm:block text-[9px] font-bold tracking-[0.14em] text-slate-400 uppercase mt-0.5 md:text-[10px]">
                Health &amp; Pharmaceuticals
              </span>
            </div>
          </NavLink>

          {/* =====================================================
              ✦ DESKTOP PREMIUM SEARCH BAR (Download App এর পরিবর্তে) ✦
          ===================================================== */}
          <div
            ref={desktopSearchRef}
            className="relative hidden flex-1 max-w-md md:block mx-2"
          >
            <form
              onSubmit={handleSearchSubmit}
              className="group flex items-center rounded-2xl border border-slate-200/90 bg-slate-50/90 p-1 pl-3 shadow-2xs transition-all duration-200 focus-within:border-emerald-500 focus-within:bg-white focus-within:shadow-md focus-within:ring-4 focus-within:ring-emerald-500/10"
            >
              <FaSearch className="mr-2.5 shrink-0 text-xs text-slate-400 group-focus-within:text-emerald-600 transition" />
              <input
                type="text"
                value={searchTerm}
                onFocus={() => {
                  ensureCatalogLoaded();
                  if (searchTerm.trim()) setShowDropdown(true);
                }}
                onChange={handleSearchChange}
                placeholder="Search medicine (e.g. Napa, Seclo)..."
                className="w-full bg-transparent text-xs font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none lg:text-sm"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm("");
                    setShowDropdown(false);
                  }}
                  aria-label="Clear search"
                  className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 transition"
                >
                  <FaTimes className="text-[10px]" />
                </button>
              )}
              <button
                type="submit"
                className="shrink-0 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition hover:from-emerald-700 hover:to-teal-700 active:scale-95"
              >
                Search
              </button>
            </form>

            {renderSuggestionsDropdown()}
          </div>

          {/* DESKTOP NAVIGATION */}
          <nav className="hidden items-center gap-1.5 md:flex shrink-0">
            <NavLink to="/" className={navLinkClass}>
              Home
            </NavLink>

            <NavLink to="/allproduct" className={navLinkClass}>
              Medicines
            </NavLink>

            {user && (
              <NavLink to="/my-orders" className={navLinkClass}>
                My Orders
              </NavLink>
            )}

            {(role === "admin" || role === "super-admin") && (
              <NavLink to="/dashboard/order-list" className={navLinkClass}>
                Dashboard
              </NavLink>
            )}

            {user && (
              <NavLink
                to="/cart"
                className="relative mx-1 flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-600 transition"
              >
                <FaShoppingCart size={18} />
                {cart.length > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-extrabold text-white shadow-xs">
                    {cart.length}
                  </span>
                )}
              </NavLink>
            )}

            {!user ? (
              <div className="flex items-center gap-2 pl-1">
                <NavLink
                  to="/login"
                  className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50 transition"
                >
                  Login
                </NavLink>
                <NavLink
                  to="/register"
                  className="rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-bold text-white hover:bg-slate-800 transition"
                >
                  Register
                </NavLink>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 pl-1">
                <span className="hidden xl:block max-w-[130px] truncate text-sm font-bold text-slate-700">
                  {user.displayName || user.email}
                </span>
                <button
                  onClick={handleLogout}
                  className="rounded-xl bg-red-600 px-3.5 py-2 text-sm font-bold text-white shadow-xs hover:bg-red-700 transition"
                >
                  Logout
                </button>
              </div>
            )}
          </nav>

          {/* MOBILE RIGHT: QUICK SEARCH FOCUS + CART */}
          <div className="flex items-center gap-1.5 md:hidden">
            <button
              type="button"
              onClick={() => mobileInputRef.current?.focus()}
              aria-label="Focus search"
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 active:scale-95 transition"
            >
              <FaSearch size={15} />
            </button>

            <NavLink
              to={user ? "/cart" : "/login"}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-700 active:scale-95"
              aria-label="Cart"
            >
              <FaShoppingCart size={17} />
              {cart.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-extrabold text-white">
                  {cart.length}
                </span>
              )}
            </NavLink>
          </div>
        </div>

        {/* =====================================================
            ✦ MOBILE PREMIUM FULL-WIDTH SEARCH BAR ROW ✦
        ===================================================== */}
        <div
          ref={mobileSearchRef}
          className="relative px-3 pb-2.5 pt-0.5 md:hidden"
        >
          <form
            onSubmit={handleSearchSubmit}
            className="flex items-center rounded-xl border border-slate-200/90 bg-slate-50/90 p-1 pl-3 shadow-2xs transition-all focus-within:border-emerald-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-emerald-500/15"
          >
            <FaSearch className="mr-2 shrink-0 text-xs text-emerald-600" />
            <input
              ref={mobileInputRef}
              type="text"
              value={searchTerm}
              onFocus={() => {
                ensureCatalogLoaded();
                if (searchTerm.trim()) setShowDropdown(true);
              }}
              onChange={handleSearchChange}
              placeholder="ওষুধ খুঁজুন (যেমন: Napa, Seclo, Sergel)..."
              className="w-full bg-transparent text-xs font-medium text-slate-700 placeholder:text-slate-400 focus:outline-none"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm("");
                  setShowDropdown(false);
                }}
                aria-label="Clear search"
                className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200/70"
              >
                <FaTimes className="text-[10px]" />
              </button>
            )}
            <button
              type="submit"
              className="shrink-0 rounded-lg bg-gradient-to-r from-emerald-600 to-teal-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs active:scale-95"
            >
              Search
            </button>
          </form>

          {renderSuggestionsDropdown()}
        </div>
      </header>

      {/* =====================================================
          MOBILE SLIDE-OVER APP DRAWER MENU
      ===================================================== */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity"
            onClick={closeMenu}
          />

          <div className="relative z-10 flex w-72 max-w-[82vw] flex-col bg-white shadow-2xl">
            {/* Drawer Header */}
            <div className="bg-gradient-to-br from-emerald-900 via-emerald-800 to-teal-900 p-4 text-white">
              <div className="flex items-center justify-between">
                <span className="rounded-lg bg-emerald-500/20 border border-emerald-400/30 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-200">
                  NovaCare BD
                </span>
                <button
                  onClick={closeMenu}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white"
                >
                  <FaTimes className="text-xs" />
                </button>
              </div>

              {/* Pro Logo in Drawer */}
              <div className="mt-3 flex items-center gap-2.5 pb-2 border-b border-white/10">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 font-bold text-base">
                  ✦
                </div>
                <div>
                  <h3 className="text-base font-black text-white leading-tight">
                    Nova<span className="text-emerald-300">Care</span>
                  </h3>
                  <p className="text-[9px] text-emerald-200">
                    Health &amp; Pharmaceuticals
                  </p>
                </div>
              </div>

              {user ? (
                <div className="mt-3 flex items-center gap-2.5">
                  <FaUserCircle className="text-3xl text-emerald-300 shrink-0" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-white">
                      {user.displayName || "Valued Customer"}
                    </p>
                    <p className="truncate text-[10px] text-emerald-200">
                      {user.email}
                    </p>
                    {role && (
                      <span className="mt-0.5 inline-block rounded bg-amber-400 px-1.5 py-0.2 text-[9px] font-black uppercase text-slate-900">
                        {role}
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="mt-2.5">
                  <p className="text-[11px] text-emerald-200">
                    অর্ডার ট্র্যাক করতে লগইন করুন
                  </p>
                </div>
              )}
            </div>

            {/* Drawer Links */}
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              <NavLink
                to="/"
                onClick={closeMenu}
                className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
              >
                <FaHome className="text-sm text-emerald-600" />
                <span>Home</span>
              </NavLink>

              <NavLink
                to="/allproduct"
                onClick={closeMenu}
                className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
              >
                <FaPills className="text-sm text-emerald-600" />
                <span>All Medicines</span>
              </NavLink>

              {user && (
                <NavLink
                  to="/my-orders"
                  onClick={closeMenu}
                  className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"
                >
                  <FaClipboardList className="text-sm text-emerald-600" />
                  <span>My Orders</span>
                </NavLink>
              )}

              {(role === "admin" || role === "super-admin") && (
                <NavLink
                  to="/dashboard/order-list"
                  onClick={closeMenu}
                  className="flex items-center gap-3 rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs font-extrabold text-amber-900 hover:bg-amber-100"
                >
                  <FaTachometerAlt className="text-sm text-amber-600" />
                  <span>Admin Dashboard</span>
                </NavLink>
              )}

              {!user ? (
                <div className="grid grid-cols-2 gap-2 pt-3 border-t border-slate-100 mt-2">
                  <NavLink
                    to="/login"
                    onClick={closeMenu}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2 text-xs font-extrabold text-slate-700 hover:bg-slate-50"
                  >
                    <FaSignInAlt />
                    <span>Login</span>
                  </NavLink>

                  <NavLink
                    to="/register"
                    onClick={closeMenu}
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-xs font-extrabold text-white hover:bg-slate-800"
                  >
                    <FaUserPlus />
                    <span>Register</span>
                  </NavLink>
                </div>
              ) : (
                <div className="pt-3 border-t border-slate-100 mt-2">
                  <button
                    onClick={() => {
                      handleLogout();
                      closeMenu();
                    }}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-50 py-2.5 text-xs font-extrabold text-red-600 hover:bg-red-100"
                  >
                    <FaSignOutAlt />
                    <span>Logout</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================
          FIXED BOTTOM MOBILE APP NAVIGATION BAR (ONLY ON MOBILE)
      ===================================================== */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 px-2 py-1 backdrop-blur-md shadow-[0_-4px_20px_rgba(0,0,0,0.06)] md:hidden">
        <div className="mx-auto grid max-w-md grid-cols-5 items-center">
          <NavLink to="/" className={bottomTabClass} onClick={closeMenu}>
            <FaHome className="text-lg" />
            <span>Home</span>
          </NavLink>

          <NavLink
            to="/allproduct"
            className={bottomTabClass}
            onClick={closeMenu}
          >
            <FaPills className="text-lg" />
            <span>Medicines</span>
          </NavLink>

          {/* Center Floating Cart Button */}
          <NavLink
            to={user ? "/cart" : "/login"}
            onClick={closeMenu}
            className="relative -top-3 mx-auto flex h-12 w-12 flex-col items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/30 active:scale-95 transition"
          >
            <FaShoppingCart className="text-lg" />
            {cart.length > 0 && (
              <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-black text-white ring-2 ring-white">
                {cart.length}
              </span>
            )}
          </NavLink>

          {user ? (
            <NavLink
              to="/my-orders"
              className={bottomTabClass}
              onClick={closeMenu}
            >
              <FaClipboardList className="text-lg" />
              <span>Orders</span>
            </NavLink>
          ) : (
            <button
              type="button"
              onClick={() => {
                closeMenu();
                window.scrollTo({ top: 0, behavior: "smooth" });
                setTimeout(() => mobileInputRef.current?.focus(), 200);
              }}
              className="flex flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-bold text-emerald-600"
            >
              <FaSearch className="text-lg" />
              <span>Search</span>
            </button>
          )}

          {role === "admin" || role === "super-admin" ? (
            <NavLink
              to="/dashboard/order-list"
              className={bottomTabClass}
              onClick={closeMenu}
            >
              <FaTachometerAlt className="text-lg" />
              <span>Admin</span>
            </NavLink>
          ) : user ? (
            <button
              onClick={() => setMenuOpen(true)}
              className="flex flex-col items-center justify-center gap-1 py-1.5 text-[11px] font-bold text-slate-500"
            >
              <FaUserCircle className="text-lg" />
              <span>Account</span>
            </button>
          ) : (
            <NavLink to="/login" className={bottomTabClass} onClick={closeMenu}>
              <FaUserCircle className="text-lg" />
              <span>Login</span>
            </NavLink>
          )}
        </div>
      </nav>
    </>
  );
}

export default Navbar;
