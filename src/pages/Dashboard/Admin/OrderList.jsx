import React, { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import Swal from "sweetalert2";
import {
  FaCalendarAlt,
  FaPrint,
  FaSearch,
  FaPhoneAlt,
  FaStore,
  FaEdit,
  FaSave,
  FaTimes,
  FaSyncAlt,
  FaEnvelope,
  FaCheckCircle,
  FaTruck,
  FaChevronDown,
  FaChevronUp,
} from "react-icons/fa";
import useAuth from "../../../hooks/useAuth";

const API_URL = (
  import.meta.env.VITE_API_URL || "https://medpharm-server-3.onrender.com"
).trim();

const CACHE_KEY = "novacare_pharmacy_orders_cache_24hr_v8";

export default function OrderList() {
  const { user } = useAuth();

  const [orders, setOrders] = useState(() => {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [loading, setLoading] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'due' | 'paid' | 'delivered' | 'pending'
  const [selectedCycleFilter, setSelectedCycleFilter] = useState("all-30days");

  const [expandedRows, setExpandedRows] = useState({});
  const [busyKey, setBusyKey] = useState(null);

  // Edit Modal State
  const [editingPharmacy, setEditingPharmacy] = useState(null);
  const [editPaidAmount, setEditPaidAmount] = useState(0);
  const [editDueAmount, setEditDueAmount] = useState(0);
  const [editDueNote, setEditDueNote] = useState("");
  const [editDeliveryStatus, setEditDeliveryStatus] = useState("Pending");
  const [isSavingDue, setIsSavingDue] = useState(false);

  // =========================================================================
  // বিস্তারিত / আলাদা বাটন টগল ফাংশন
  // =========================================================================
  const toggleExpandRow = (rowUniqueKey) => {
    setExpandedRows((prev) => ({
      ...prev,
      [rowUniqueKey]: !prev[rowUniqueKey],
    }));
  };

  // =========================================================================
  // AUTH HEADER
  // =========================================================================
  const getAuthHeaders = async () => {
    const headers = {};
    if (user) {
      try {
        const token =
          typeof user.getIdToken === "function" ? await user.getIdToken() : "";
        if (token) headers["Authorization"] = `Bearer ${token}`;
      } catch (e) {
        console.warn("Token error:", e);
      }
    }
    return headers;
  };

  // =========================================================================
  // 1. BACKEND থেকে অর্ডার ফেচ করা
  // =========================================================================
  const fetchOrders = async (showToast = false) => {
    try {
      setIsSyncing(true);
      if (orders.length === 0) setLoading(true);

      const headers = await getAuthHeaders();
      const res = await axios.get(`${API_URL}/api/orders`, {
        headers,
        timeout: 20000,
      });

      let fetched = [];
      if (res.data?.success && Array.isArray(res.data.orders)) {
        fetched = res.data.orders;
      } else if (Array.isArray(res.data)) {
        fetched = res.data;
      }

      if (fetched.length > 0) {
        const normalized = fetched.map((ord) => {
          const grandTotal = Number(ord.grandTotal || ord.totalPrice || 0);
          const rawPaid =
            ord.paidAmount !== undefined && ord.paidAmount !== null
              ? Number(ord.paidAmount)
              : ord.paymentStatus === "Paid"
                ? grandTotal
                : 0;
          const paidAmount = isNaN(rawPaid) ? 0 : rawPaid;
          const dueAmount = Math.max(0, grandTotal - paidAmount);
          const customerEmail = (
            ord.customerEmail ||
            ord.email ||
            ord.userEmail ||
            ""
          ).trim();

          return {
            ...ord,
            customerEmail,
            customerName: ord.customerName || ord.name || "ফার্মেসি নাম নেই",
            grandTotal,
            paidAmount,
            dueAmount,
            dueNote: ord.dueNote || ord.note || "",
            paymentStatus:
              dueAmount <= 0 ? "Paid" : paidAmount > 0 ? "Partial" : "Unpaid",
            orderStatus: ord.orderStatus || "Pending",
          };
        });

        setOrders(normalized);
        localStorage.setItem(CACHE_KEY, JSON.stringify(normalized));

        if (showToast) {
          Swal.fire({
            toast: true,
            position: "top-end",
            icon: "success",
            title: `${normalized.length} টি অর্ডার সিঙ্ক হয়েছে`,
            timer: 1500,
            showConfirmButton: false,
          });
        }
      }
    } catch (err) {
      console.warn("Failed to load orders:", err);
    } finally {
      setLoading(false);
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    fetchOrders();
  }, [user]);

  const parseOrderDate = (order) => {
    if (order.orderDate) {
      const d = new Date(order.orderDate);
      if (!isNaN(d.getTime())) return d;
    }
    if (order.createdAt) {
      const d = new Date(order.createdAt);
      if (!isNaN(d.getTime())) return d;
    }
    return new Date();
  };

  // =========================================================================
  // 24-HR CYCLE (2:00 PM -> 2:00 PM)
  // =========================================================================
  const get24HrCycleInfo = (dateInput) => {
    const d = new Date(dateInput || Date.now());
    const cycleStart = new Date(d);
    if (d.getHours() < 14) cycleStart.setDate(cycleStart.getDate() - 1);
    cycleStart.setHours(14, 0, 0, 0);

    const cycleEnd = new Date(cycleStart);
    cycleEnd.setDate(cycleEnd.getDate() + 1);

    const year = cycleStart.getFullYear();
    const month = String(cycleStart.getMonth() + 1).padStart(2, "0");
    const day = String(cycleStart.getDate()).padStart(2, "0");
    const cycleKey = `${year}-${month}-${day}`;

    const formatShort = (dt) =>
      dt.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });

    return {
      cycleKey,
      cycleStartMs: cycleStart.getTime(),
      dayNum: day,
      monthShort: cycleStart
        .toLocaleDateString("en-GB", { month: "short" })
        .toUpperCase(),
      cycleLabel: `${formatShort(cycleStart)} ২:০০ PM → ${formatShort(cycleEnd)} ২:০০ PM`,
      cycleDisplayTitle: cycleStart.toLocaleDateString("bn-BD", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    };
  };

  // =========================================================================
  // 2. GMAIL + 24-HR CYCLE অনুযায়ী অর্ডার সাজানো
  // =========================================================================
  const consolidatedDayList = useMemo(() => {
    const now = new Date();
    const activeCycleInfo = get24HrCycleInfo(now);
    const activeCycleKey = activeCycleInfo.cycleKey;
    const thirtyDaysAgoMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;

    const recentOrders = orders.filter(
      (o) => parseOrderDate(o).getTime() >= thirtyDaysAgoMs,
    );

    const dayPharmacyMap = {};

    recentOrders.forEach((order, ordIdx) => {
      const orderDate = parseOrderDate(order);
      const {
        cycleKey,
        cycleStartMs,
        dayNum,
        monthShort,
        cycleLabel,
        cycleDisplayTitle,
      } = get24HrCycleInfo(orderDate);

      if (!dayPharmacyMap[cycleKey]) {
        const diffDays = Math.round(
          (activeCycleInfo.cycleStartMs - cycleStartMs) / (24 * 60 * 60 * 1000),
        );
        const relativeTag =
          diffDays === 0
            ? "আজ · চলতি শিফট"
            : diffDays === 1
              ? "গতকাল"
              : `${diffDays} দিন আগে`;

        dayPharmacyMap[cycleKey] = {
          cycleKey,
          dayNum,
          monthShort,
          relativeTag,
          diffDays,
          dateLabel: cycleDisplayTitle,
          cycleLabel,
          isCurrentCycle: cycleKey === activeCycleKey,
          pharmacies: {},
        };
      }

      // Gmail আলাদা হলে আলাদা অর্ডার গ্রুপ হবে
      const rawEmail = (
        order.customerEmail ||
        order.email ||
        order.userEmail ||
        ""
      )
        .trim()
        .toLowerCase();
      const rawIdentity = (
        order.customerName ||
        order.phone ||
        order._id ||
        `item-${ordIdx}`
      )
        .trim()
        .toLowerCase();
      const pKey = rawEmail
        ? `email::${rawEmail}::${rawIdentity}`
        : `noemail::${rawIdentity}`;

      const orderId = order._id || `ord_${ordIdx}`;
      const existing = dayPharmacyMap[cycleKey].pharmacies[pKey];
      const currentItems = Array.isArray(order.items) ? order.items : [];
      const orderTotal = Number(order.grandTotal || 0);
      const paid = Number(
        order.paidAmount ?? (order.paymentStatus === "Paid" ? orderTotal : 0),
      );
      const singleDue = Math.max(0, orderTotal - paid);
      const invNo = order.invoiceNo || String(orderId).substring(0, 8);
      const isOrderDelivered = ["delivered", "completed"].includes(
        String(order.orderStatus || "").toLowerCase(),
      );

      const singleOrder = {
        ...order,
        _id: orderId,
        customerEmail: rawEmail || order.customerEmail || "",
        invoiceNo: invNo,
        grandTotal: orderTotal,
        paidAmount: paid,
        dueAmount: singleDue,
        paymentStatus:
          singleDue <= 0 ? "Paid" : paid > 0 ? "Partial" : "Unpaid",
        deliveryStatus: isOrderDelivered ? "Delivered" : "Pending",
        parsedDate: orderDate,
      };

      if (!existing) {
        dayPharmacyMap[cycleKey].pharmacies[pKey] = {
          rowUniqueKey: `${cycleKey}__${pKey}`,
          pharmacyKey: pKey,
          pharmacyName: order.customerName || "ফার্মেসি নাম নেই",
          email: rawEmail,
          phone: order.phone || "N/A",
          address: order.address || "",
          dateKey: cycleKey,
          dateLabel: `${cycleDisplayTitle} (${cycleLabel})`,
          cycleLabel,
          orderCount: 1,
          invoiceNumbers: [invNo],
          grandTotal: orderTotal,
          paidAmount: paid,
          dueAmount: singleDue,
          dueNote: order.dueNote || "",
          deliveryStatus: isOrderDelivered ? "Delivered" : "Pending",
          paymentStatus:
            singleDue <= 0 ? "Paid" : paid > 0 ? "Partial" : "Unpaid",
          allItems: [...currentItems],
          orderIds: [orderId],
          orders: [singleOrder],
        };
      } else {
        existing.orderCount += 1;
        if (!existing.invoiceNumbers.includes(invNo)) {
          existing.invoiceNumbers.push(invNo);
        }
        existing.grandTotal += orderTotal;
        existing.paidAmount += paid;
        existing.dueAmount = Math.max(
          0,
          existing.grandTotal - existing.paidAmount,
        );
        if (order.dueNote && !existing.dueNote.includes(order.dueNote)) {
          existing.dueNote = existing.dueNote
            ? `${existing.dueNote}; ${order.dueNote}`
            : order.dueNote;
        }
        if (!isOrderDelivered) {
          existing.deliveryStatus = "Pending";
        }
        existing.paymentStatus =
          existing.dueAmount <= 0
            ? "Paid"
            : existing.paidAmount > 0
              ? "Partial"
              : "Unpaid";
        existing.allItems = [...existing.allItems, ...currentItems];
        if (!existing.orderIds.includes(orderId)) {
          existing.orderIds.push(orderId);
          existing.orders.push(singleOrder);
        }
      }
    });

    return Object.keys(dayPharmacyMap)
      .sort((a, b) => b.localeCompare(a))
      .map((cycleKey) => {
        const item = dayPharmacyMap[cycleKey];
        let pharmacyList = Object.values(item.pharmacies);

        pharmacyList.forEach((p) => {
          p.orders.sort((a, b) => b.parsedDate - a.parsedDate);
        });

        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          pharmacyList = pharmacyList.filter(
            (p) =>
              p.pharmacyName.toLowerCase().includes(q) ||
              (p.email && p.email.toLowerCase().includes(q)) ||
              p.phone.toLowerCase().includes(q) ||
              p.invoiceNumbers.some((inv) => inv.toLowerCase().includes(q)),
          );
        }

        if (statusFilter === "due") {
          pharmacyList = pharmacyList.filter((p) => p.dueAmount > 0);
        } else if (statusFilter === "paid") {
          pharmacyList = pharmacyList.filter((p) => p.dueAmount <= 0);
        } else if (statusFilter === "delivered") {
          pharmacyList = pharmacyList.filter(
            (p) => p.deliveryStatus === "Delivered",
          );
        } else if (statusFilter === "pending") {
          pharmacyList = pharmacyList.filter(
            (p) => p.deliveryStatus !== "Delivered",
          );
        }

        const dailyTotalSales = pharmacyList.reduce(
          (sum, p) => sum + p.grandTotal,
          0,
        );
        const dailyTotalPaid = pharmacyList.reduce(
          (sum, p) => sum + p.paidAmount,
          0,
        );
        const dailyTotalDue = Math.max(0, dailyTotalSales - dailyTotalPaid);
        const dailyTotalOrders = pharmacyList.reduce(
          (sum, p) => sum + p.orderCount,
          0,
        );

        return {
          dateKey: cycleKey,
          dayNum: item.dayNum,
          monthShort: item.monthShort,
          relativeTag: item.relativeTag,
          diffDays: item.diffDays,
          dateLabel: item.dateLabel,
          cycleLabel: item.cycleLabel,
          isCurrentCycle: item.isCurrentCycle,
          pharmacies: pharmacyList,
          dailyTotalSales,
          dailyTotalPaid,
          dailyTotalDue,
          dailyTotalOrders,
        };
      })
      .filter((day) => {
        if (
          day.pharmacies.length === 0 &&
          (searchQuery.trim() || statusFilter !== "all")
        ) {
          return false;
        }
        if (selectedCycleFilter === "current-cycle") return day.isCurrentCycle;
        return true;
      });
  }, [orders, searchQuery, statusFilter, selectedCycleFilter]);

  const summaryStats = useMemo(() => {
    let totalSales = 0;
    let totalPaid = 0;
    let totalDue = 0;
    let totalOrders = 0;

    consolidatedDayList.forEach((day) => {
      totalSales += day.dailyTotalSales;
      totalPaid += day.dailyTotalPaid;
      totalDue += day.dailyTotalDue;
      totalOrders += day.dailyTotalOrders;
    });

    return { totalSales, totalPaid, totalDue, totalOrders };
  }, [consolidatedDayList]);

  // =========================================================================
  // 3. ইনভয়েস ডেটা তৈরি (আলাদা বা একসাথে প্রিন্টের জন্য)
  // =========================================================================
  const buildInvoiceState = (pharmacy, subsetOrders = null) => {
    const targetOrders =
      Array.isArray(subsetOrders) && subsetOrders.length > 0
        ? subsetOrders
        : pharmacy.orders;

    const grandTotal = targetOrders.reduce(
      (sum, o) => sum + Number(o.grandTotal || 0),
      0,
    );
    const paidAmount = targetOrders.reduce(
      (sum, o) => sum + Number(o.paidAmount || 0),
      0,
    );
    const dueAmount = Math.max(0, grandTotal - paidAmount);
    const allItems = targetOrders.flatMap((o) =>
      Array.isArray(o.items) ? o.items : [],
    );
    const invoiceNumbers = targetOrders.map(
      (o) => o.invoiceNo || String(o._id).substring(0, 8),
    );
    const orderIds = targetOrders.map((o) => o._id);
    const notes = [
      ...new Set(targetOrders.map((o) => o.dueNote).filter(Boolean)),
    ];
    const allDelivered = targetOrders.every(
      (o) => o.deliveryStatus === "Delivered",
    );

    const payload = {
      _id: orderIds[0] || pharmacy.pharmacyKey,
      customerName: pharmacy.pharmacyName,
      customerEmail: pharmacy.email || pharmacy.phone || "",
      phone: pharmacy.phone,
      address: pharmacy.address,
      items: allItems,
      grandTotal,
      paidAmount,
      dueAmount,
      dueNote: notes.join("; "),
      orderStatus: allDelivered ? "Delivered" : "Pending",
      paymentStatus:
        dueAmount <= 0 ? "Paid" : paidAmount > 0 ? "Partial" : "Unpaid",
      orderDate:
        targetOrders.length === 1
          ? targetOrders[0].orderDate ||
            targetOrders[0].createdAt ||
            pharmacy.dateKey
          : pharmacy.dateKey,
      originalOrderIds: orderIds,
      orderCount: targetOrders.length,
      invoiceNumbers,
      invoiceNo: invoiceNumbers.join(", "),
      notes,
    };

    return {
      combinedOrder: payload,
      ...(targetOrders.length === 1 ? { order: targetOrders[0] } : {}),
    };
  };

  // =========================================================================
  // 4. ১-ক্লিক PAID & DELIVERED আপডেট
  // =========================================================================
  const handleQuickAction = async (
    targetOrders,
    actionType,
    labelName,
    actionKey,
  ) => {
    if (!targetOrders || targetOrders.length === 0) return;
    setBusyKey(actionKey);

    try {
      const headers = await getAuthHeaders();
      const orderUpdates = {};

      for (const ord of targetOrders) {
        const ordTotal = Number(ord.grandTotal || 0);
        const currentDelivered = ["delivered", "completed"].includes(
          String(ord.orderStatus || "").toLowerCase(),
        );

        const nextPaid =
          actionType === "mark-paid" ? ordTotal : Number(ord.paidAmount || 0);
        const nextDue = Math.max(0, ordTotal - nextPaid);
        const nextPaymentStatus =
          nextDue <= 0 ? "Paid" : nextPaid > 0 ? "Partial" : "Unpaid";
        const nextOrderStatus =
          actionType === "toggle-delivered"
            ? currentDelivered
              ? "Pending"
              : "Delivered"
            : ord.orderStatus || "Pending";

        orderUpdates[ord._id] = {
          paidAmount: nextPaid,
          dueAmount: nextDue,
          paymentStatus: nextPaymentStatus,
          orderStatus: nextOrderStatus,
        };

        try {
          await axios.patch(
            `${API_URL}/api/orders/${ord._id}`,
            {
              paidAmount: nextPaid,
              dueAmount: nextDue,
              paymentStatus: nextPaymentStatus,
              orderStatus: nextOrderStatus,
            },
            { headers, timeout: 8000 },
          );
        } catch (err) {
          console.warn(`Order ${ord._id} update failed:`, err);
        }
      }

      const updatedOrders = orders.map((o) =>
        orderUpdates[o._id] ? { ...o, ...orderUpdates[o._id] } : o,
      );

      setOrders(updatedOrders);
      localStorage.setItem(CACHE_KEY, JSON.stringify(updatedOrders));

      const nowDelivered = Object.values(orderUpdates).every(
        (u) => u.orderStatus === "Delivered",
      );

      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title:
          actionType === "mark-paid"
            ? `${labelName} — Paid হয়েছে`
            : nowDelivered
              ? `${labelName} — Delivered হয়েছে`
              : `${labelName} — Pending করা হয়েছে`,
        timer: 1400,
        showConfirmButton: false,
      });
    } finally {
      setBusyKey(null);
    }
  };

  // =========================================================================
  // 5. বাকি ও নোট এডিট মোডাল
  // =========================================================================
  const handleOpenEditDue = (p) => {
    setEditingPharmacy(p);
    const total = Number(p.grandTotal || 0);
    const paid = Number(p.paidAmount || 0);
    setEditPaidAmount(paid);
    setEditDueAmount(Math.max(0, total - paid));
    setEditDueNote(p.dueNote || "");
    setEditDeliveryStatus(p.deliveryStatus || "Pending");
  };

  const handlePaidChange = (newPaid) => {
    const validPaid = isNaN(Number(newPaid)) ? 0 : Math.max(0, Number(newPaid));
    setEditPaidAmount(validPaid);
    if (editingPharmacy) {
      setEditDueAmount(
        Math.max(0, Number(editingPharmacy.grandTotal || 0) - validPaid),
      );
    }
  };

  const handleSaveDue = async () => {
    if (!editingPharmacy) return;
    setIsSavingDue(true);

    const targetPaid = Math.max(0, Number(editPaidAmount || 0));
    const targetDue = Math.max(
      0,
      Number(editingPharmacy.grandTotal || 0) - targetPaid,
    );

    try {
      const headers = await getAuthHeaders();
      let remainingPaid = targetPaid;
      const orderUpdates = {};

      for (let i = 0; i < editingPharmacy.orderIds.length; i++) {
        const orderId = editingPharmacy.orderIds[i];
        const matchOrd = orders.find((o) => o._id === orderId);
        const ordTotal = Number(matchOrd?.grandTotal || 0);

        const ordPaid =
          i === editingPharmacy.orderIds.length - 1
            ? remainingPaid
            : Math.min(ordTotal, remainingPaid);
        remainingPaid = Math.max(0, remainingPaid - ordPaid);

        const ordDue = Math.max(0, ordTotal - ordPaid);
        const ordStatus =
          ordDue <= 0 ? "Paid" : ordPaid > 0 ? "Partial" : "Unpaid";

        orderUpdates[orderId] = {
          paid: ordPaid,
          due: ordDue,
          status: ordStatus,
        };

        try {
          await axios.patch(
            `${API_URL}/api/orders/${orderId}`,
            {
              paidAmount: ordPaid,
              dueAmount: ordDue,
              dueNote: editDueNote.trim(),
              orderStatus: editDeliveryStatus,
              paymentStatus: ordStatus,
            },
            { headers, timeout: 8000 },
          );
        } catch (e) {
          console.warn(`Order ${orderId} update failed:`, e);
        }
      }

      const updatedOrders = orders.map((o) => {
        if (orderUpdates[o._id]) {
          const upd = orderUpdates[o._id];
          return {
            ...o,
            paidAmount: upd.paid,
            dueAmount: upd.due,
            dueNote: editDueNote.trim(),
            orderStatus: editDeliveryStatus,
            paymentStatus: upd.status,
          };
        }
        return o;
      });

      setOrders(updatedOrders);
      localStorage.setItem(CACHE_KEY, JSON.stringify(updatedOrders));

      Swal.fire({
        toast: true,
        position: "top-end",
        icon: "success",
        title: `সেভ সম্পন্ন (বাকি: ৳${targetDue.toLocaleString()})`,
        timer: 1500,
        showConfirmButton: false,
      });

      setEditingPharmacy(null);
    } finally {
      setIsSavingDue(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100/70">
      <div className="mx-auto max-w-6xl px-3 py-6 sm:px-6 space-y-5">
        {/* 1. CLEAN TOP BAR */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 rounded-2xl bg-white p-5 border border-slate-200 shadow-2xs">
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 tracking-tight">
              অর্ডার ও ইনভয়েস ম্যানেজমেন্ট
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              দিন অনুযায়ী হাইলাইট করা অর্ডার, Gmail ভিত্তিক আলাদা তালিকা এবং
              একসাথে/আলাদা ইনভয়েস প্রিন্ট
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
              <FaCalendarAlt className="text-emerald-600 text-xs" />
              <select
                value={selectedCycleFilter}
                onChange={(e) => setSelectedCycleFilter(e.target.value)}
                className="bg-transparent text-xs font-bold text-slate-700 focus:outline-none cursor-pointer"
              >
                <option value="all-30days">বিগত ৩০ দিনের শিফট</option>
                <option value="current-cycle">
                  চলতি ২৪-ঘণ্টা (২ PM – ২ PM)
                </option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => fetchOrders(true)}
              disabled={isSyncing}
              className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-2 text-xs shadow-2xs transition cursor-pointer disabled:opacity-50"
            >
              <FaSyncAlt className={isSyncing ? "animate-spin" : ""} />
              <span>{isSyncing ? "সিঙ্ক হচ্ছে" : "রিফ্রেশ"}</span>
            </button>
          </div>
        </div>

        {/* 2. COMPACT SUMMARY STRIP */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3">
            <span className="text-[11px] font-bold text-slate-400">
              মোট অর্ডার ({summaryStats.totalOrders} টি)
            </span>
            <p className="mt-0.5 text-lg font-black text-slate-900 tabular-nums">
              ৳ {summaryStats.totalSales.toLocaleString()}
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3">
            <span className="text-[11px] font-bold text-emerald-600">
              পরিশোধিত (Paid)
            </span>
            <p className="mt-0.5 text-lg font-black text-emerald-700 tabular-nums">
              ৳ {summaryStats.totalPaid.toLocaleString()}
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3">
            <span className="text-[11px] font-bold text-rose-500">
              মোট বাকি (Due)
            </span>
            <p className="mt-0.5 text-lg font-black text-rose-600 tabular-nums">
              ৳ {summaryStats.totalDue.toLocaleString()}
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 flex flex-col justify-center">
            <span className="text-[11px] font-bold text-slate-400">
              মোট দিন
            </span>
            <p className="mt-0.5 text-sm font-extrabold text-slate-800">
              {consolidatedDayList.length} টি দিনের হিসাব
            </p>
          </div>
        </div>

        {/* 3. FILTER & SEARCH BAR */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all", label: "সব" },
              { id: "due", label: "বাকি (Due)" },
              { id: "paid", label: "পেইড (Paid)" },
              { id: "delivered", label: "Delivered" },
              { id: "pending", label: "Pending" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition cursor-pointer ${
                  statusFilter === tab.id
                    ? "bg-slate-900 text-white shadow-2xs"
                    : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-80">
            <FaSearch className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
            <input
              type="text"
              placeholder="Gmail, নাম, ফোন বা ইনভয়েস..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-8 text-xs font-medium text-slate-700 placeholder-slate-400 focus:border-emerald-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <FaTimes className="text-xs" />
              </button>
            )}
          </div>
        </div>

        {/* 4. DAY-BY-DAY HIGHLIGHTED ORDER BLOCKS */}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <div className="mx-auto h-9 w-9 animate-spin rounded-full border-4 border-slate-200 border-t-emerald-600" />
            <p className="mt-3 text-xs font-bold text-slate-500">
              অর্ডার লোড হচ্ছে...
            </p>
          </div>
        ) : consolidatedDayList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
            <FaStore className="mx-auto text-3xl text-slate-300 mb-2" />
            <h3 className="text-sm font-bold text-slate-700">
              কোনো অর্ডার পাওয়া যায়নি
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              ফিল্টার বা সার্চ পরিবর্তন করে দেখুন।
            </p>
          </div>
        ) : (
          <div className="space-y-8">
            {consolidatedDayList.map((day) => {
              const isToday = day.isCurrentCycle;
              const isYesterday = day.diffDays === 1;

              return (
                <section
                  key={day.dateKey}
                  className={`rounded-3xl border-2 overflow-hidden shadow-sm transition ${
                    isToday
                      ? "border-emerald-500/70 bg-emerald-50/30 ring-4 ring-emerald-500/10"
                      : isYesterday
                        ? "border-indigo-300/80 bg-indigo-50/20"
                        : "border-slate-300/80 bg-white"
                  }`}
                >
                  {/* HIGHLIGHTED DAY BANNER */}
                  <div
                    className={`px-4 py-4 sm:px-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                      isToday
                        ? "bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white"
                        : isYesterday
                          ? "bg-gradient-to-r from-slate-800 via-indigo-900 to-slate-800 text-white"
                          : "bg-gradient-to-r from-slate-800 to-slate-900 text-white"
                    }`}
                  >
                    <div className="flex items-center gap-3.5">
                      {/* Mini Calendar Date Box */}
                      <div
                        className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl font-black leading-none shadow-sm ${
                          isToday
                            ? "bg-white text-emerald-800"
                            : "bg-white/15 text-white border border-white/20"
                        }`}
                      >
                        <span className="text-lg">{day.dayNum}</span>
                        <span className="text-[9px] tracking-wider uppercase mt-0.5 opacity-80">
                          {day.monthShort}
                        </span>
                      </div>

                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide ${
                              isToday
                                ? "bg-amber-300 text-slate-950"
                                : isYesterday
                                  ? "bg-indigo-400 text-slate-950"
                                  : "bg-white/20 text-white"
                            }`}
                          >
                            {day.relativeTag}
                          </span>
                          <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-[10px] font-bold text-white/90">
                            ⏰ {day.cycleLabel}
                          </span>
                        </div>

                        <h2 className="mt-1 text-base sm:text-lg font-black tracking-tight text-white">
                          {day.dateLabel}
                        </h2>
                        <p className="text-[11px] text-white/75 font-medium">
                          {day.pharmacies.length} টি ফার্মেসি ·{" "}
                          {day.dailyTotalOrders} টি অর্ডার
                        </p>
                      </div>
                    </div>

                    {/* Daily Totals Highlight Pills */}
                    <div className="flex flex-wrap items-center gap-2.5 tabular-nums">
                      <div className="rounded-xl bg-white/15 border border-white/15 px-3.5 py-2 backdrop-blur-xs">
                        <span className="block text-[10px] font-bold text-white/75">
                          দিনের মোট বিক্রি
                        </span>
                        <span className="text-sm font-black text-white">
                          ৳ {day.dailyTotalSales.toLocaleString()}
                        </span>
                      </div>

                      <div className="rounded-xl bg-emerald-400/20 border border-emerald-300/30 px-3.5 py-2">
                        <span className="block text-[10px] font-bold text-emerald-100">
                          দিনের আদায়
                        </span>
                        <span className="text-sm font-black text-emerald-200">
                          ৳ {day.dailyTotalPaid.toLocaleString()}
                        </span>
                      </div>

                      {day.dailyTotalDue > 0 ? (
                        <div className="rounded-xl bg-rose-500/30 border border-rose-300/40 px-3.5 py-2">
                          <span className="block text-[10px] font-bold text-rose-100">
                            দিনের বাকি
                          </span>
                          <span className="text-sm font-black text-white">
                            ৳ {day.dailyTotalDue.toLocaleString()}
                          </span>
                        </div>
                      ) : (
                        <div className="rounded-xl bg-white/10 border border-white/15 px-3.5 py-2">
                          <span className="block text-[10px] font-bold text-emerald-100">
                            হিসাব
                          </span>
                          <span className="text-xs font-black text-emerald-200">
                            সব ক্লিয়ার ✓
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Pharmacy Cards Inside This Day */}
                  <div className="p-3 sm:p-5 space-y-3 bg-slate-50/60">
                    {day.pharmacies.map((pharmacy) => {
                      const isExpanded = !!expandedRows[pharmacy.rowUniqueKey];
                      const isPaid = pharmacy.dueAmount <= 0;
                      const isDelivered =
                        pharmacy.deliveryStatus === "Delivered";
                      const groupBusy =
                        busyKey === `paid-${pharmacy.rowUniqueKey}` ||
                        busyKey === `del-${pharmacy.rowUniqueKey}`;

                      return (
                        <div
                          key={pharmacy.rowUniqueKey}
                          className={`rounded-2xl border bg-white shadow-2xs transition overflow-hidden ${
                            isToday
                              ? "border-emerald-200/80 hover:border-emerald-400"
                              : "border-slate-200/90 hover:border-slate-300"
                          }`}
                        >
                          {/* Main Card Content */}
                          <div className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            {/* Left: Pharmacy + Gmail + Phone */}
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-base font-black text-slate-900">
                                  {pharmacy.pharmacyName}
                                </h3>
                                <span className="rounded-lg bg-slate-100 px-2 py-0.5 text-[11px] font-bold text-slate-600">
                                  {pharmacy.orderCount} টি অর্ডার
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                                <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-600">
                                  <FaEnvelope className="text-[11px]" />
                                  <span>{pharmacy.email || "Gmail নেই"}</span>
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <FaPhoneAlt className="text-[10px] text-slate-400" />
                                  <span>{pharmacy.phone}</span>
                                </span>
                              </div>

                              {pharmacy.dueNote && (
                                <p className="text-[11px] font-medium text-amber-700 bg-amber-50 inline-block px-2 py-0.5 rounded-md">
                                  নোট: {pharmacy.dueNote}
                                </p>
                              )}
                            </div>

                            {/* Right: Financials + Action Controls */}
                            <div className="flex flex-col sm:flex-row sm:items-center gap-4 lg:gap-6">
                              {/* Clean Numbers */}
                              <div className="flex items-center gap-5 tabular-nums border-t sm:border-t-0 pt-3 sm:pt-0 border-slate-100">
                                <div>
                                  <span className="block text-[10px] font-bold text-slate-400">
                                    মোট বিল
                                  </span>
                                  <span className="text-sm font-black text-slate-900">
                                    ৳{pharmacy.grandTotal.toLocaleString()}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[10px] font-bold text-emerald-600">
                                    পরিশোধিত
                                  </span>
                                  <span className="text-sm font-bold text-emerald-700">
                                    ৳{pharmacy.paidAmount.toLocaleString()}
                                  </span>
                                </div>
                                <div>
                                  <span className="block text-[10px] font-bold text-rose-500">
                                    বাকি
                                  </span>
                                  <span
                                    className={`text-sm font-black ${
                                      isPaid
                                        ? "text-emerald-600"
                                        : "text-rose-600"
                                    }`}
                                  >
                                    {isPaid
                                      ? "৳0"
                                      : `৳${pharmacy.dueAmount.toLocaleString()}`}
                                  </span>
                                </div>
                              </div>

                              {/* Clean Single-Click Buttons */}
                              <div className="flex flex-wrap items-center gap-2">
                                {isPaid ? (
                                  <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-bold text-emerald-700">
                                    <FaCheckCircle className="text-[11px]" />
                                    <span>Paid</span>
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={groupBusy}
                                    onClick={() =>
                                      handleQuickAction(
                                        pharmacy.orders,
                                        "mark-paid",
                                        pharmacy.pharmacyName,
                                        `paid-${pharmacy.rowUniqueKey}`,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white transition cursor-pointer disabled:opacity-50"
                                  >
                                    <FaCheckCircle className="text-[11px]" />
                                    <span>Paid করুন</span>
                                  </button>
                                )}

                                <button
                                  type="button"
                                  disabled={groupBusy}
                                  onClick={() =>
                                    handleQuickAction(
                                      pharmacy.orders,
                                      "toggle-delivered",
                                      pharmacy.pharmacyName,
                                      `del-${pharmacy.rowUniqueKey}`,
                                    )
                                  }
                                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition cursor-pointer disabled:opacity-50 ${
                                    isDelivered
                                      ? "bg-sky-50 border border-sky-200 text-sky-700 hover:bg-sky-100"
                                      : "bg-slate-100 hover:bg-sky-600 hover:text-white text-slate-700"
                                  }`}
                                  title={
                                    isDelivered
                                      ? "ক্লিক করলে Pending হবে"
                                      : "ক্লিক করলে Delivered হবে"
                                  }
                                >
                                  <FaTruck className="text-[11px]" />
                                  <span>
                                    {isDelivered ? "Delivered ✓" : "Delivered"}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleOpenEditDue(pharmacy)}
                                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-600 cursor-pointer"
                                  title="আংশিক পেমেন্ট বা নোট লিখুন"
                                >
                                  <FaEdit className="text-[11px]" />
                                </button>

                                <Link
                                  to={`/dashboard/invoice/${
                                    pharmacy.orderIds?.[0] ||
                                    pharmacy.pharmacyKey
                                  }`}
                                  state={buildInvoiceState(pharmacy)}
                                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-white transition"
                                >
                                  <FaPrint className="text-[11px]" />
                                  <span>
                                    {pharmacy.orderCount > 1
                                      ? "একসাথে প্রিন্ট"
                                      : "ইনভয়েস"}
                                  </span>
                                </Link>

                                <button
                                  type="button"
                                  onClick={() =>
                                    toggleExpandRow(pharmacy.rowUniqueKey)
                                  }
                                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition cursor-pointer ${
                                    isExpanded
                                      ? "border-indigo-600 bg-indigo-600 text-white"
                                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                                  }`}
                                >
                                  <span>
                                    {pharmacy.orderCount > 1
                                      ? `আলাদা (${pharmacy.orderCount})`
                                      : "বিস্তারিত"}
                                  </span>
                                  {isExpanded ? (
                                    <FaChevronUp className="text-[10px]" />
                                  ) : (
                                    <FaChevronDown className="text-[10px]" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* EXPANDED: প্রতিটি অর্ডারের বিস্তারিত ও আলাদা ইনভয়েস */}
                          {isExpanded && (
                            <div className="border-t border-slate-200 bg-slate-50/80 px-4 py-3.5 sm:px-5 space-y-2.5">
                              {pharmacy.orders.map((ord, idx) => {
                                const ordPaid = ord.dueAmount <= 0;
                                const ordDelivered =
                                  ord.deliveryStatus === "Delivered";
                                const ordBusy =
                                  busyKey === `s-paid-${ord._id}` ||
                                  busyKey === `s-del-${ord._id}`;
                                const itemsList = Array.isArray(ord.items)
                                  ? ord.items
                                  : [];

                                return (
                                  <div
                                    key={ord._id}
                                    className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5 shadow-2xs"
                                  >
                                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                                      <div className="flex flex-wrap items-center gap-2 text-xs">
                                        <span className="rounded-md bg-slate-900 px-1.5 py-0.5 text-[10px] font-black text-white">
                                          #{idx + 1}
                                        </span>
                                        <span className="font-mono font-bold text-slate-800">
                                          {ord.invoiceNo}
                                        </span>
                                        <span className="text-[11px] text-slate-400">
                                          {ord.parsedDate.toLocaleString(
                                            "en-GB",
                                            {
                                              day: "2-digit",
                                              month: "short",
                                              hour: "2-digit",
                                              minute: "2-digit",
                                              hour12: true,
                                            },
                                          )}
                                        </span>
                                      </div>

                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-xs font-black text-slate-900 tabular-nums mr-1">
                                          ৳{ord.grandTotal.toLocaleString()}
                                          {ord.dueAmount > 0 && (
                                            <span className="ml-1.5 text-[11px] font-bold text-rose-600">
                                              (বাকি ৳
                                              {ord.dueAmount.toLocaleString()})
                                            </span>
                                          )}
                                        </span>

                                        {ordPaid ? (
                                          <span className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                                            Paid ✓
                                          </span>
                                        ) : (
                                          <button
                                            type="button"
                                            disabled={ordBusy}
                                            onClick={() =>
                                              handleQuickAction(
                                                [ord],
                                                "mark-paid",
                                                ord.invoiceNo,
                                                `s-paid-${ord._id}`,
                                              )
                                            }
                                            className="rounded-lg bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer disabled:opacity-50"
                                          >
                                            Paid করুন
                                          </button>
                                        )}

                                        <button
                                          type="button"
                                          disabled={ordBusy}
                                          onClick={() =>
                                            handleQuickAction(
                                              [ord],
                                              "toggle-delivered",
                                              ord.invoiceNo,
                                              `s-del-${ord._id}`,
                                            )
                                          }
                                          className={`rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer transition disabled:opacity-50 ${
                                            ordDelivered
                                              ? "bg-sky-50 border border-sky-200 text-sky-700 hover:bg-sky-100"
                                              : "bg-slate-100 text-slate-700 hover:bg-sky-600 hover:text-white"
                                          }`}
                                        >
                                          {ordDelivered
                                            ? "Delivered ✓"
                                            : "Delivered"}
                                        </button>

                                        <Link
                                          to={`/dashboard/invoice/${ord._id}`}
                                          state={buildInvoiceState(pharmacy, [
                                            ord,
                                          ])}
                                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 hover:bg-slate-800 px-3 py-1 text-[11px] font-bold text-white"
                                        >
                                          <FaPrint className="text-[10px]" />
                                          <span>আলাদা প্রিন্ট</span>
                                        </Link>
                                      </div>
                                    </div>

                                    {itemsList.length > 0 ? (
                                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pt-2 border-t border-slate-100">
                                        {itemsList.map((it, itemIdx) => {
                                          const itemName =
                                            it.medicineName ||
                                            it.name ||
                                            it.title ||
                                            "Medicine";
                                          const qty = Number(
                                            it.quantity || it.qty || 1,
                                          );
                                          const price = Number(
                                            it.sellingPrice ||
                                              it.price ||
                                              it.unitPrice ||
                                              0,
                                          );

                                          return (
                                            <div
                                              key={`${ord._id}_item_${itemIdx}`}
                                              className="flex items-center justify-between rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px]"
                                            >
                                              <span className="font-semibold text-slate-700 truncate pr-2">
                                                {itemName}
                                              </span>
                                              <span className="shrink-0 font-bold text-slate-900 tabular-nums">
                                                {qty} × ৳{price}
                                              </span>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    ) : (
                                      <p className="text-[11px] text-slate-400 pt-1 border-t border-slate-100">
                                        এই অর্ডারে কোনো আইটেম পাওয়া যায়নি।
                                      </p>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>

      {/* 5. EDIT DUE & NOTE MODAL */}
      {editingPharmacy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-900">
                  {editingPharmacy.pharmacyName}
                </h3>
                {editingPharmacy.email && (
                  <p className="text-xs font-semibold text-indigo-600">
                    {editingPharmacy.email}
                  </p>
                )}
              </div>
              <button
                onClick={() => setEditingPharmacy(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              >
                <FaTimes />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="flex justify-between items-center rounded-xl bg-slate-50 p-3 border border-slate-100">
                <span className="text-slate-500 font-bold">মোট বিল:</span>
                <span className="text-base font-black text-slate-900 tabular-nums">
                  ৳{editingPharmacy.grandTotal.toLocaleString()}
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    পরিশোধিত টাকা (৳):
                  </label>
                  <button
                    type="button"
                    onClick={() => handlePaidChange(editingPharmacy.grandTotal)}
                    className="font-bold text-emerald-600 hover:underline cursor-pointer"
                  >
                    পুরোটা Paid দিন
                  </button>
                </div>
                <input
                  type="number"
                  min="0"
                  max={editingPharmacy.grandTotal}
                  value={editPaidAmount}
                  onChange={(e) => handlePaidChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-sm font-bold focus:border-emerald-500 focus:outline-none tabular-nums"
                />
                <p className="mt-1.5 text-xs font-bold text-rose-600 tabular-nums">
                  অবশিষ্ট বাকি: ৳{editDueAmount.toLocaleString()}
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  ডেলিভারি স্ট্যাটাস:
                </label>
                <select
                  value={editDeliveryStatus}
                  onChange={(e) => setEditDeliveryStatus(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-bold focus:border-emerald-500 focus:outline-none cursor-pointer"
                >
                  <option value="Delivered">Delivered (সম্পন্ন)</option>
                  <option value="Pending">Pending (অপেক্ষমান)</option>
                  <option value="Processing">Processing</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  নোট:
                </label>
                <textarea
                  rows={2}
                  placeholder="বাকি বা ডেলিভারি নোট লিখুন..."
                  value={editDueNote}
                  onChange={(e) => setEditDueNote(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 p-2.5 text-xs font-medium focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                onClick={() => setEditingPharmacy(null)}
                className="rounded-xl bg-slate-100 hover:bg-slate-200 px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
              >
                বাতিল
              </button>
              <button
                onClick={handleSaveDue}
                disabled={isSavingDue}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <FaSave />
                <span>{isSavingDue ? "সেভ হচ্ছে..." : "সেভ করুন"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
