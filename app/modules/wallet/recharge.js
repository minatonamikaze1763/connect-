import { api } from "../../../services/api-client.js";

let sdkPromise;
function checkoutSdk() {
  if (!sdkPromise) sdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Razorpay Checkout unavailable."));
    script.onerror = () => reject(new Error("Razorpay Checkout could not load."));
    document.head.append(script);
  }).catch(error => { sdkPromise = undefined; throw error; });
  return sdkPromise;
}

function paise(input) {
  if (!/^\d{1,6}(?:\.\d{1,2})?$/.test(input)) return null;
  const [whole, fraction = ""] = input.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function mountRecharge(section, refreshBalance) {
  const form = section.querySelector("form");
  const status = section.querySelector('[role="status"]');
  const history = section.querySelector("ul");
  const currency = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
  let org, request, verification, generation = 0;

  function endpoint(path = "") {
    return `/wallet/recharges${path}?organizationId=${encodeURIComponent(org.id)}`;
  }
  function report(error, target) {
    if (org === target) status.textContent = error.message;
  }

  async function load(target) {
    const snapshot = ++generation;
    try {
      const response = await api(endpoint());
      if (snapshot !== generation || org !== target) return;
      form.hidden = !response.enabled;
      history.replaceChildren();
      for (const order of response.items) {
        const row = document.createElement("li");
        row.textContent = `${currency.format(order.walletCreditPaise / 100)} credits · ${order.status}${order.reconciled ? " · credited" : ""}`;
        if (order.status === "paid") {
          const invoice = document.createElement("button");
          invoice.textContent = "Download invoice";
          invoice.addEventListener("click", async () => {
            if (org !== target) return;
            try {
              const result = await api(endpoint(`/${encodeURIComponent(order.id)}/invoice`));
              if (org !== target) return;
              const bytes = Uint8Array.from(atob(result.content), value => value.charCodeAt(0));
              const object = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
              const anchor = document.createElement("a");
              anchor.href = object;
              anchor.download = result.name;
              anchor.click();
              setTimeout(() => URL.revokeObjectURL(object), 1000);
            } catch (error) { report(error, target); }
          });
          row.append(" ", invoice);
          if (!order.reconciled) {
            const retry = document.createElement("button");
            retry.textContent = "Reconcile verified recharge";
            retry.addEventListener("click", async () => {
              if (org !== target) return;
              try {
                await api(endpoint(`/${encodeURIComponent(order.id)}/reconcile`), { method: "POST" });
                if (org !== target) return;
                await load(target);
                await refreshBalance();
              } catch (error) { report(error, target); }
            });
            row.append(" ", retry);
          }
        }
        history.append(row);
      }
    } catch (error) { report(error, target); }
  }

  async function verify(target, id, payment) {
    const latest = org === target;
    const path = `/wallet/recharges/${encodeURIComponent(id)}/verify?organizationId=${encodeURIComponent(target.id)}`;
    try {
      await api(path, { method: "POST", data: payment });
      if (org !== target) return;
      verification = null;
      request = null;
      form.reset();
      status.textContent = "Payment verified and wallet credited.";
      await load(target);
      await refreshBalance();
    } catch (error) {
      if (latest && org === target) {
        verification = { id, payment };
        status.textContent = "Verification is pending. Use the recharge button to retry verification without paying again.";
      }
    }
  }

  form.addEventListener("submit", async event => {
    event.preventDefault();
    const target = org;
    if (!target) return;
    const button = form.querySelector("button");
    button.disabled = true;
    let awaitingCheckout = false;
    try {
      if (verification) {
        await verify(target, verification.id, verification.payment);
        return;
      }
      const amountPaise = paise(form.elements.namedItem("amount").value);
      if (amountPaise === null || amountPaise < 10000 || amountPaise > 10000000) {
        status.textContent = "Enter an amount between ₹100 and ₹100,000.";
        return;
      }
      if (request?.amountPaise !== amountPaise) request = { amountPaise, requestKey: crypto.randomUUID() };
      const Razorpay = await checkoutSdk();
      if (org !== target) return;
      const order = await api(endpoint(), { method: "POST", data: request });
      if (org !== target) return;
      const popup = new Razorpay({
        key: order.keyId, order_id: order.providerOrder, amount: order.amountPaise, currency: "INR",
        name: "NDC Connect", description: "Wallet service credits plus GST",
        modal: { ondismiss: () => { button.disabled = false; } },
        handler: async reply => {
          await verify(target, order.id, { paymentId: reply.razorpay_payment_id, signature: reply.razorpay_signature });
          button.disabled = false;
        }
      });
      popup.open();
      awaitingCheckout = true;
    } catch (error) { report(error, target); }
    finally { if (!awaitingCheckout) button.disabled = false; }
  });

  return {
    show(target) {
      if (org === target) return;
      org = target;
      section.hidden = false;
      load(target);
    },
    hide() {
      generation++;
      org = null;
      verification = null;
      request = null;
      section.hidden = true;
      form.hidden = true;
      form.reset();
      status.textContent = "";
      history.replaceChildren();
    }
  };
}
