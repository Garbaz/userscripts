// ==UserScript==
// @name         Amazon JP Checkout Collector with Toasts
// @namespace    http://tampermonkey.net/
// @version      1.3
// @description  Collect, export, and clear subtotals, shipping, and delivery date from Amazon JP checkout with toast notifications
// @match        https://www.amazon.co.jp/checkout/*
// @grant        GM_setValue
// @grant        GM_getValue
// @run-at       document-idle
// ==/UserScript==

(function() {
    'use strict';

    // Create floating buttons container
    const container = document.createElement("div");
    Object.assign(container.style, {
        position: "fixed",
        bottom: "20px",
        right: "20px",
        zIndex: 9999,
        display: "flex",
        flexDirection: "column",
        gap: "6px"
    });
    document.body.appendChild(container);

    // Toast container (top-left)
    const toastContainer = document.createElement("div");
    Object.assign(toastContainer.style, {
        position: "fixed",
        top: "20px",
        left: "20px",
        zIndex: 10000
    });
    document.body.appendChild(toastContainer);

    // Helper: create buttons
    function createButton(text, bg, onClick) {
        const btn = document.createElement("button");
        btn.innerText = text;
        Object.assign(btn.style, {
            padding: "8px 12px",
            background: bg,
            color: "#000",
            border: "none",
            borderRadius: "4px",
            cursor: "pointer",
            fontSize: "14px",
            boxShadow: "0 2px 6px rgba(0,0,0,0.3)"
        });
        btn.addEventListener("click", onClick);
        container.appendChild(btn);
    }

    // Show toast message
    function showToast(message, duration = 2000) {
        const toast = document.createElement("div");
        toast.innerText = message;
        Object.assign(toast.style, {
            background: "#333",
            color: "#fff",
            padding: "8px 12px",
            borderRadius: "4px",
            marginBottom: "6px",
            opacity: 0,
            transition: "opacity 0.5s",
            fontSize: "14px",
            boxShadow: "0 2px 6px rgba(0,0,0,0.3)"
        });
        toastContainer.appendChild(toast);
        requestAnimationFrame(() => { toast.style.opacity = 1; });
        setTimeout(() => {
            toast.style.opacity = 0;
            setTimeout(() => toastContainer.removeChild(toast), 500);
        }, duration);
    }

    // Function to collect data
    function collectData() {
        const t1 = document.getElementById("subtotals-transactional-table")?.innerText;
        if (!t1) {
            showToast("Could not find subtotals table.");
            return;
        }

        const getJPY = label =>
            t1.split(label)[1]?.match(/JPY\s*([0-9,]+)/)?.[1];

        const subtotal = getJPY("商品の小計");
        const shipping = getJPY("配送料・手数料");

        const dateText = document
            .getElementById("pri-intl-jp-eur-agPromiseReferenceForRadioLabel")
            ?.innerText.trim();

        const record = `${subtotal};${shipping};${dateText}`;

        const list = GM_getValue("records", []);
        list.push(record);
        GM_setValue("records", list);

        console.log("Added record:", record);
        showToast(`Record added: ${record}`);
    }

    // Function to export data
    function exportData() {
        const list = GM_getValue("records", []);
        if (list.length === 0) {
            showToast("No records to export.");
            return;
        }

        const blob = new Blob([list.join("\n")], { type: "text/plain" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "amazon_checkout_records.txt";
        a.click();
        URL.revokeObjectURL(url);

        showToast("Records exported!");
    }

    // Function to clear data
    function clearData() {
        GM_setValue("records", []);
        showToast("All records cleared!");
        console.log("All records cleared.");
    }

    // Add buttons
    createButton("Collect Data", "#ff9900", collectData);
    createButton("Export Data", "#00cc66", exportData);
    createButton("Clear Data", "#ff4444", clearData);

})();
