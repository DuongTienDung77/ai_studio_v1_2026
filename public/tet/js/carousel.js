// Cả hai danh mục dùng chung một định dạng giá Việt Nam (₫), kể cả live region.
let priceFormatter;
function preparePrices() {
  priceFormatter ??= new Intl.NumberFormat("vi-VN");
}
function formatPrice(value) {
  preparePrices();
  return priceFormatter.format(value) + "₫";
}

function createCarousel(dialog, items, { buildCard, viewItem, onMove }) {
  const track = dialog.querySelector(".deals-track");
  const pagination = dialog.querySelector(".deals-dots");
  const status = dialog.querySelector('[role="status"]');
  const count = items.length;
  let index = 0;
  let swipe;
  let swiped = false;

  function makeCard(item, position) {
    const card = buildCard(item);
    const view = card.querySelector(".deal-view");
    card.addEventListener("click", event => {
      if (event.target.closest(".deal-details")) return;
      const offset = position - index;
      if (offset) move(offset);
      if (event.target === view) viewItem(card, item);
    });
    track.append(card);
    return card;
  }

  // Two copies let the last and first items slide past each other offscreen.
  const cards = items.concat(items).map(makeCard);
  const dots = items.map((item, i) => {
    const dot = document.createElement("button");
    dot.type = "button";
    language.onChange(() => dot.setAttribute("aria-label", translate("Show " + item.name, "Xem " + item.viName)));
    dot.addEventListener("click", () => {
      const distance = (i - (index % count) + count) % count;
      move(distance > count / 2 ? distance - count : distance);
    });
    pagination.append(dot);
    return dot;
  });

  function announce() {
    const item = items[index % count];
    status.textContent = translate(item.name, item.viName) + ", " + formatPrice(item.sale ?? item.price);
  }
  language.onChange(announce);

  function move(delta) {
    const focusCard = track.contains(document.activeElement);
    onMove?.();
    index = (index + delta + cards.length) % cards.length;
    cards.forEach((card, i) => {
      const offset = ((i - index + count * 3) % cards.length) - count;
      const distance = Math.abs(offset);
      card.dataset.distance = Math.min(3, distance);
      card.style.setProperty("--side", Math.sign(offset));
      card.inert = distance > 1;
      card.querySelector(".deal-view").tabIndex = distance === 0 ? 0 : -1;
    });
    dots.forEach((dot, i) => dot.setAttribute("aria-current", String(i === index % count)));
    announce();
    if (focusCard) cards[index].querySelector(".deal-view").focus({ preventScroll: true });
  }

  dialog.querySelector(".deals-prev").addEventListener("click", () => move(-1));
  dialog.querySelector(".deals-next").addEventListener("click", () => move(1));
  dialog.addEventListener(
    "pointerdown",
    () => {
      swiped = false;
    },
    true,
  );
  dialog.addEventListener(
    "click",
    event => {
      if (swiped && event.detail) event.stopPropagation();
    },
    true,
  );
  dialog.addEventListener("keydown", event => {
    if (track.hidden || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  });

  track.addEventListener("pointerdown", event => {
    if (event.isPrimary && event.button === 0 && !event.target.closest("input")) {
      swipe = { x: event.clientX, y: event.clientY, id: event.pointerId };
    }
  });
  track.addEventListener("pointercancel", () => {
    swipe = null;
  });
  dialog.addEventListener("pointerup", event => {
    if (swipe?.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    swipe = null;
    if (Math.abs(dx) > Math.max(30, Math.abs(dy))) {
      swiped = true;
      move(dx < 0 ? 1 : -1);
    }
  });

  return {
    reset() {
      move(-index);
    },
  };
}
