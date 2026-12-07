import * as ROT from "https://esm.sh/rot-js";
import {
    player, inventory, MAX_INVENTORY, getTotalAtk, getTotalDef, gainExp, gainGold,
    decreaseBelly, restoreBelly, applyNaturalRegen, resetPlayer,
    getMaxPlusForFloor, syncEquipmentName
} from "./player.js";
import {
    MAP_WIDTH, MAP_HEIGHT, currentMapSize, mapData, explored, stairsPos, shopKeeper,
    monsters, items, currentFloor, rollMonsterGold,
    updateExplored, generateNewFloor, spawnMonster, updateMonsters, goToNextFloor, resetFloorToFirst
} from "./dungeon.js";
import {
    initSpriteLoader,
    setupSpriteOverlay,
    renderSpriteOverlay
} from "./spriteLoader.js";

const VIEW_WIDTH = 21;
const VIEW_HEIGHT = 15;
const BEST_FLOOR_STORAGE_KEY = "roguelike_best_floor_v1";

let mainDisplay = new ROT.Display({
    width: VIEW_WIDTH,
    height: VIEW_HEIGHT,
    fontSize: 32,
    forceSquareRatio: true
});
document.getElementById("board").appendChild(mainDisplay.getContainer());

const boardContainerEl = document.getElementById("board");
setupSpriteOverlay(boardContainerEl);

let miniDisplay = new ROT.Display({
    width: MAP_WIDTH,
    height: MAP_HEIGHT,
    fontSize: 4,
    forceSquareRatio: true
});
document.getElementById("minimap").appendChild(miniDisplay.getContainer());

let turnCount = 0;
let inputBuffer = "";
let selectedItemIndex = null;
let selectedEquippedSlot = null; // "weapon" | "shield" | null
let isGameStarted = false;
let isGameInitialized = false;
let isAnimating = false;
let isGameOver = false;
let isShopOpen = false;
let bestFloor = loadBestFloor();

const titleScreenEl = document.getElementById("title-screen");
const gameShellEl = document.getElementById("game-shell");
const startGameBtn = document.getElementById("start-game-btn");
const openHelpBtn = document.getElementById("open-help-btn");
const bestFloorDisplayEl = document.getElementById("best-floor-display");
const gameoverBoxEl = document.getElementById("gameover-box");
const gameoverSummaryEl = document.getElementById("gameover-summary");

let goldDisplayEl = null;
let shopTriggerBtnEl = null;
let shopModalEl = null;
let fuseBtnEl = null;
let weaponFuseBtnEl = null;
let shieldFuseBtnEl = null;

function ensureGoldDisplay() {
    if (goldDisplayEl) return goldDisplayEl;
    const defEl = document.getElementById("player-def");
    if (defEl && defEl.parentNode) {
        const wrapper = document.createElement("div");
        wrapper.style.marginTop = "4px";
        wrapper.innerHTML = `所持金: <span id="player-gold" style="color:#ffd700;font-weight:bold;">${player.gold}</span>G`;
        defEl.parentNode.insertAdjacentElement("afterend", wrapper);
        goldDisplayEl = document.getElementById("player-gold");
    }
    return goldDisplayEl;
}

function ensureShopUI() {
    if (!shopTriggerBtnEl) {
        const swingBtn = document.getElementById("swing-attack-btn");
        if (swingBtn && swingBtn.parentNode) {
            const btn = document.createElement("button");
            btn.id = "open-shop-btn";
            btn.type = "button";
            btn.innerText = "ショップ [B]";
            btn.style.marginLeft = "6px";
            btn.style.cursor = "pointer";
            btn.style.backgroundColor = "#2b2408";
            btn.style.color = "#ffd700";
            btn.style.border = "1px solid #caa02a";
            btn.onclick = () => toggleShopModal();
            swingBtn.parentNode.insertBefore(btn, swingBtn.nextSibling);
            shopTriggerBtnEl = btn;
        }
    }

    if (!shopModalEl) {
        const modal = document.createElement("div");
        modal.id = "shop-modal";
        modal.style.display = "none";
        modal.style.position = "fixed";
        modal.style.top = "50%";
        modal.style.left = "50%";
        modal.style.transform = "translate(-50%, -50%)";
        modal.style.zIndex = "100";
        modal.style.width = "460px";
        modal.style.maxWidth = "92vw";
        modal.style.maxHeight = "82vh";
        modal.style.overflowY = "auto";
        modal.style.backgroundColor = "#121622";
        modal.style.color = "#eee";
        modal.style.border = "2px solid #ffd700";
        modal.style.borderRadius = "8px";
        modal.style.padding = "14px";
        modal.style.boxShadow = "0 10px 30px rgba(0,0,0,0.75)";
        modal.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #334;padding-bottom:8px;margin-bottom:10px;">
                <div>
                    <strong style="color:#ffd700;font-size:16px;">行商人の店</strong>
                    <span id="shop-gold-label" style="margin-left:10px;color:#ffd700;font-size:13px;"></span>
                </div>
                <button id="close-shop-btn" type="button" style="cursor:pointer;background:#2a2f40;color:#fff;border:1px solid #556;padding:3px 8px;">閉じる [Esc]</button>
            </div>
            <div style="margin-bottom:12px;">
                <div style="font-size:13px;color:#8cf;margin-bottom:6px;">■ 商品を買う</div>
                <div id="shop-buy-list"></div>
            </div>
            <div style="margin-bottom:12px;">
                <div style="font-size:13px;color:#8f8;margin-bottom:6px;">■ 装備を強化する（この階層の上限: <span id="shop-max-plus"></span>）</div>
                <div id="shop-enhance-list"></div>
            </div>
            <div>
                <div style="font-size:13px;color:#fa8;margin-bottom:6px;">■ ポーチのアイテムを売る</div>
                <div id="shop-sell-list"></div>
            </div>
        `;
        document.body.appendChild(modal);
        shopModalEl = modal;

        document.getElementById("close-shop-btn").addEventListener("click", () => closeShopModal());
    }
}

function isNearShopKeeper() {
    if (!shopKeeper) return false;
    const dist = Math.max(Math.abs(player.x - shopKeeper.x), Math.abs(player.y - shopKeeper.y));
    return dist <= 1;
}

function openShopModal() {
    ensureShopUI();
    if (!shopKeeper) {
        logMessage("この階層には行商人がいない。");
        return;
    }
    if (!isNearShopKeeper()) {
        logMessage("行商人（S）の隣まで近づいてから話しかけよう！");
        return;
    }
    isShopOpen = true;
    selectedItemIndex = null;
    selectedEquippedSlot = null;
    inputBuffer = "";
    renderShopModal();
    shopModalEl.style.display = "block";
    updateUI();
}

function closeShopModal() {
    isShopOpen = false;
    if (shopModalEl) {
        shopModalEl.style.display = "none";
    }
    updateUI();
}

function toggleShopModal() {
    if (isShopOpen) {
        closeShopModal();
    } else {
        openShopModal();
    }
}

function getItemSellPrice(item) {
    if (!item) return 0;
    if (item.type === "heal") return (item.healAmount ?? 15) >= 35 ? 25 : 12;
    if (item.type === "food") return (item.restoreAmount ?? 40) >= 75 ? 28 : 15;
    if (item.type === "scroll_fire") return (item.fireDamage ?? 12) >= 20 ? 35 : 20;
    if (item.type === "staff_lightning" || item.type === "staff_knockback") {
        return 25 + (item.charges ?? 1) * 10;
    }
    if (item.type === "weapon" || item.type === "shield") {
        syncEquipmentName(item);
        const baseVal = 25 + (item.basePower ?? 1) * 6;
        const plusVal = (item.plus ?? 0) * 12;
        const affixVal = item.affix ? 25 : 0;
        return baseVal + plusVal + affixVal;
    }
    return 10;
}

function getEnhanceCost(equip, floor) {
    syncEquipmentName(equip);
    const nextPlus = (equip.plus ?? 0) + 1;
    return Math.max(20, (30 + nextPlus * 20) * (1 + Math.max(0, floor - 1) * 0.08) | 0);
}

function buyShopEntry(entryIndex) {
    if (!shopKeeper || !Array.isArray(shopKeeper.stock)) return;
    const entry = shopKeeper.stock[entryIndex];
    if (!entry) return;

    if (inventory.length >= MAX_INVENTORY) {
        logMessage("ポーチがいっぱいで買えない！（上限20個）");
        return;
    }
    if (player.gold < entry.price) {
        logMessage("ゴールドが足りない！");
        return;
    }

    player.gold -= entry.price;
    const purchased = { ...entry.item };
    if (purchased.affix) {
        purchased.affix = { ...purchased.affix };
    }
    if (purchased.type === "weapon" || purchased.type === "shield") {
        syncEquipmentName(purchased);
    }
    inventory.push(purchased);
    shopKeeper.stock.splice(entryIndex, 1);

    logMessage(`${purchased.name}を ${entry.price}G で購入した！`);
    updateUI();
    renderShopModal();
}

function sellInventoryItem(invIndex) {
    if (invIndex < 0 || invIndex >= inventory.length) return;
    const target = inventory[invIndex];
    if (!target) return;

    const price = getItemSellPrice(target);
    inventory.splice(invIndex, 1);
    player.gold += price;

    logMessage(`${target.name}を ${price}G で売却した！（所持金: ${player.gold}G）`);
    updateUI();
    renderShopModal();
}

function enhanceEquippedInShop(slot) {
    const equip = slot === "weapon" ? player.weapon : player.shield;
    if (!equip) {
        logMessage("強化できる装備がない。");
        return;
    }
    syncEquipmentName(equip);
    const maxPlus = getMaxPlusForFloor(currentFloor);
    const curPlus = equip.plus ?? 0;
    if (curPlus >= maxPlus) {
        logMessage(`${equip.name}はすでにこの階層の強化上限（+${maxPlus}）に達している。`);
        return;
    }

    const cost = getEnhanceCost(equip, currentFloor);
    if (player.gold < cost) {
        logMessage("強化するためのゴールドが足りない！");
        return;
    }

    player.gold -= cost;
    equip.plus = curPlus + 1;
    syncEquipmentName(equip);

    logMessage(`行商人の腕で ${equip.name} に強化！（${cost}G 消費・1ターン経過）`);
    updateUI();
    renderShopModal();
    advanceTurn();
}

function renderShopModal() {
    ensureShopUI();
    if (!shopModalEl || !shopKeeper) return;

    const goldLabel = document.getElementById("shop-gold-label");
    if (goldLabel) goldLabel.innerText = `所持金: ${player.gold}G`;

    const maxPlusEl = document.getElementById("shop-max-plus");
    const maxPlus = getMaxPlusForFloor(currentFloor);
    if (maxPlusEl) maxPlusEl.innerText = `+${maxPlus}`;

    const buyListEl = document.getElementById("shop-buy-list");
    if (buyListEl) {
        buyListEl.innerHTML = "";
        if (!shopKeeper.stock || shopKeeper.stock.length === 0) {
            buyListEl.innerHTML = `<div style="color:#888;font-size:12px;">売り切れました。</div>`;
        } else {
            shopKeeper.stock.forEach((entry, idx) => {
                const it = entry.item;
                if (it.type === "weapon" || it.type === "shield") syncEquipmentName(it);
                const row = document.createElement("div");
                row.style.display = "flex";
                row.style.justifyContent = "space-between";
                row.style.alignItems = "center";
                row.style.padding = "4px 6px";
                row.style.marginBottom = "4px";
                row.style.backgroundColor = "#1a2033";
                row.style.borderRadius = "4px";
                row.style.fontSize = "12px";

                const chargeInfo = typeof it.charges === "number" ? `(${it.charges})` : "";
                const nameColor = it.affix ? "#ffd700" : "#eee";
                const infoSpan = document.createElement("span");
                infoSpan.style.color = nameColor;
                infoSpan.innerText = `${it.name}${chargeInfo} - ${entry.price}G`;

                const btn = document.createElement("button");
                btn.type = "button";
                btn.innerText = "買う";
                btn.disabled = player.gold < entry.price || inventory.length >= MAX_INVENTORY;
                btn.style.cursor = btn.disabled ? "not-allowed" : "pointer";
                btn.onclick = () => buyShopEntry(idx);

                row.appendChild(infoSpan);
                row.appendChild(btn);
                buyListEl.appendChild(row);
            });
        }
    }

    const enhListEl = document.getElementById("shop-enhance-list");
    if (enhListEl) {
        enhListEl.innerHTML = "";
        const slots = [
            { key: "weapon", label: "武器", eq: player.weapon },
            { key: "shield", label: "盾", eq: player.shield }
        ];
        slots.forEach(({ key, label, eq }) => {
            const row = document.createElement("div");
            row.style.display = "flex";
            row.style.justifyContent = "space-between";
            row.style.alignItems = "center";
            row.style.padding = "4px 6px";
            row.style.marginBottom = "4px";
            row.style.backgroundColor = "#1a2033";
            row.style.borderRadius = "4px";
            row.style.fontSize = "12px";

            if (!eq) {
                row.innerHTML = `<span style="color:#777;">${label}: なし</span>`;
            } else {
                syncEquipmentName(eq);
                const curPlus = eq.plus ?? 0;
                const isMax = curPlus >= maxPlus;
                const cost = getEnhanceCost(eq, currentFloor);

                const span = document.createElement("span");
                span.style.color = eq.affix ? "#ffd700" : "#8cf";
                span.innerText = isMax
                    ? `${label}: ${eq.name}（上限+${maxPlus}）`
                    : `${label}: ${eq.name} → +${curPlus + 1}（${cost}G）`;

                const btn = document.createElement("button");
                btn.type = "button";
                btn.innerText = isMax ? "上限" : "強化";
                btn.disabled = isMax || player.gold < cost;
                btn.style.cursor = btn.disabled ? "not-allowed" : "pointer";
                btn.onclick = () => enhanceEquippedInShop(key);

                row.appendChild(span);
                row.appendChild(btn);
            }
            enhListEl.appendChild(row);
        });
    }

    const sellListEl = document.getElementById("shop-sell-list");
    if (sellListEl) {
        sellListEl.innerHTML = "";
        if (inventory.length === 0) {
            sellListEl.innerHTML = `<div style="color:#888;font-size:12px;">売れるアイテムがありません。</div>`;
        } else {
            inventory.forEach((it, idx) => {
                if (it.type === "weapon" || it.type === "shield") syncEquipmentName(it);
                const price = getItemSellPrice(it);
                const row = document.createElement("div");
                row.style.display = "flex";
                row.style.justifyContent = "space-between";
                row.style.alignItems = "center";
                row.style.padding = "4px 6px";
                row.style.marginBottom = "4px";
                row.style.backgroundColor = "#1a2033";
                row.style.borderRadius = "4px";
                row.style.fontSize = "12px";

                const chargeInfo = typeof it.charges === "number" ? `(${it.charges})` : "";
                const span = document.createElement("span");
                span.style.color = it.affix ? "#ffd700" : "#eee";
                span.innerText = `${it.name}${chargeInfo} → +${price}G`;

                const btn = document.createElement("button");
                btn.type = "button";
                btn.innerText = "売る";
                btn.style.cursor = "pointer";
                btn.onclick = () => sellInventoryItem(idx);

                row.appendChild(span);
                row.appendChild(btn);
                sellListEl.appendChild(row);
            });
        }
    }
}

function ensureFuseButton() {
    if (fuseBtnEl) return fuseBtnEl;
    const selBoxEl = document.getElementById("selected-item-box");
    const confirmBtn = document.getElementById("confirm-use-btn");
    if (!selBoxEl || !confirmBtn || !confirmBtn.parentNode) return null;

    const btn = document.createElement("button");
    btn.id = "fuse-item-btn";
    btn.type = "button";
    btn.innerText = "素材で合成";
    btn.style.marginLeft = "6px";
    btn.style.cursor = "pointer";
    btn.style.backgroundColor = "#3a2b00";
    btn.style.color = "#ffd700";
    btn.style.border = "1px solid #b8860b";
    btn.onclick = () => {
        fuseSelectedEquipment();
    };

    confirmBtn.parentNode.insertBefore(btn, confirmBtn.nextSibling);
    fuseBtnEl = btn;
    return fuseBtnEl;
}

function ensureEquipFuseButtons() {
    const wEl = document.getElementById("eq-weapon");
    const wBtn = document.getElementById("unequip-weapon-btn");
    if (wEl && wEl.parentNode && !weaponFuseBtnEl) {
        const btn = document.createElement("button");
        btn.id = "fuse-weapon-btn";
        btn.type = "button";
        btn.innerText = "合成 [F]";
        btn.style.marginLeft = "6px";
        btn.style.fontSize = "11px";
        btn.style.cursor = "pointer";
        btn.style.backgroundColor = "#3a2b00";
        btn.style.color = "#ffd700";
        btn.style.border = "1px solid #b8860b";
        btn.onclick = (e) => {
            e.stopPropagation();
            fuseEquippedSlot("weapon");
        };
        const anchor = wBtn || wEl;
        anchor.parentNode.insertBefore(btn, anchor.nextSibling);
        weaponFuseBtnEl = btn;
    }

    const sEl = document.getElementById("eq-shield");
    const sBtn = document.getElementById("unequip-shield-btn");
    if (sEl && sEl.parentNode && !shieldFuseBtnEl) {
        const btn = document.createElement("button");
        btn.id = "fuse-shield-btn";
        btn.type = "button";
        btn.innerText = "合成 [G]";
        btn.style.marginLeft = "6px";
        btn.style.fontSize = "11px";
        btn.style.cursor = "pointer";
        btn.style.backgroundColor = "#3a2b00";
        btn.style.color = "#ffd700";
        btn.style.border = "1px solid #b8860b";
        btn.onclick = (e) => {
            e.stopPropagation();
            fuseEquippedSlot("shield");
        };
        const anchor = sBtn || sEl;
        anchor.parentNode.insertBefore(btn, anchor.nextSibling);
        shieldFuseBtnEl = btn;
    }
}

function loadBestFloor() {
    try {
        const raw = localStorage.getItem(BEST_FLOOR_STORAGE_KEY);
        const parsed = parseInt(raw, 10);
        return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
    } catch (_) {
        return 1;
    }
}

function saveBestFloor(floor) {
    try {
        localStorage.setItem(BEST_FLOOR_STORAGE_KEY, String(floor));
    } catch (_) {
    }
}

function updateBestFloorDisplay() {
    if (bestFloorDisplayEl) {
        bestFloorDisplayEl.innerText = `${bestFloor}F`;
    }
}

function recordReachedFloor(floor) {
    if (floor > bestFloor) {
        bestFloor = floor;
        saveBestFloor(bestFloor);
    }
    updateBestFloorDisplay();
}

function forceResetAllState() {
    if (typeof resetPlayer === "function") {
        resetPlayer();
    }
    player.x = 0;
    player.y = 0;
    player.char = "@";
    player.color = "#ff0";
    player.lv = 1;
    player.hp = 20;
    player.maxHp = 20;
    player.atk = 3;
    player.def = 0;
    player.exp = 0;
    player.nextExp = 10;
    player.gold = 50;
    player.dirX = 0;
    player.dirY = 1;
    player.belly = 100;
    player.maxBelly = 100;
    player.weapon = null;
    player.shield = null;
    inventory.length = 0;

    resetFloorToFirst();
    closeShopModal();
    turnCount = 0;
    inputBuffer = "";
    selectedItemIndex = null;
    selectedEquippedSlot = null;
    isGameOver = false;
    isAnimating = false;
    isGameInitialized = true;

    if (gameoverBoxEl) {
        gameoverBoxEl.classList.add("hidden");
    }
}

function startNewGameRun() {
    forceResetAllState();
    clearMessageLog();
    logMessage("ダンジョンに入った！WADXキーで移動してみよう。");

    generateNewFloor();
    if (shopKeeper) {
        logMessage(`このフロアに行商人（${shopKeeper.char}）がいるようだ！`);
    }
    player.char = "@";
    player.color = "#ff0";
    player.hp = player.maxHp;

    updateUI();
    renderAll();
}

function showGameScreen() {
    titleScreenEl.classList.add("hidden");
    gameShellEl.classList.remove("hidden");
    isGameStarted = true;

    if (!isGameInitialized || isGameOver || player.hp <= 0 || player.char === "X") {
        startNewGameRun();
    } else {
        updateUI();
        renderAll();
    }
}

function showTitleScreen() {
    isGameStarted = false;
    isGameOver = false;
    closeShopModal();
    if (gameoverBoxEl) {
        gameoverBoxEl.classList.add("hidden");
    }
    updateBestFloorDisplay();
    gameShellEl.classList.add("hidden");
    titleScreenEl.classList.remove("hidden");
    startGameBtn.innerText = isGameInitialized ? "新しくダンジョンへ挑む" : "ダンジョンへ挑む";
}

function clearMessageLog() {
    const logEl = document.getElementById("message-log");
    if (logEl) {
        logEl.innerHTML = "";
    }
}

function logMessage(msg) {
    let logEl = document.getElementById("message-log");

    let item = document.createElement("div");
    item.className = "log-item";
    item.innerText = msg;

    logEl.appendChild(item);

    if (logEl.children.length > 50) {
        logEl.removeChild(logEl.firstChild);
    }

    logEl.scrollTop = logEl.scrollHeight;
}

function triggerGameOver() {
    if (isGameOver) return;
    isGameOver = true;
    isShopOpen = false;
    if (shopModalEl) {
        shopModalEl.style.display = "none";
    }
    selectedItemIndex = null;
    selectedEquippedSlot = null;
    inputBuffer = "";
    player.hp = 0;
    player.char = "X";
    player.color = "#f00";

    recordReachedFloor(currentFloor);

    logMessage(`ゲームオーバー…！到達階層: ${currentFloor}F（最高: ${bestFloor}F） [Enter / K] でタイトルへ戻る。`);

    if (gameoverSummaryEl) {
        gameoverSummaryEl.innerText = `到達階層: ${currentFloor}F / Lv.${player.lv}（最高到達階層: ${bestFloor}F）`;
    }
    if (gameoverBoxEl) {
        gameoverBoxEl.classList.remove("hidden");
    }

    updateUI();
    renderAll();
}

function getItemDescription(item) {
    if (!item) return "";
    if (item.type === "gold") {
        return `${item.amount ?? 10}G のゴールドです。`;
    }
    if (item.type === "heal") {
        const amount = item.healAmount ?? 15;
        return `HPを ${amount} 回復します。`;
    }
    if (item.type === "food") {
        const restore = item.restoreAmount ?? 40;
        return `満腹度を ${restore} 回復します。`;
    }
    if (item.type === "weapon" || item.type === "shield") {
        syncEquipmentName(item);
        const statLabel = item.type === "weapon" ? "攻撃力" : "防御力";
        const maxPlus = getMaxPlusForFloor(currentFloor);
        const affixText = item.affix ? `【異名: ${item.affix.name}】${item.affix.desc}。` : "";
        return `${statLabel} +${item.power}（現在+${item.plus} / この階層の上限+${maxPlus}）。${affixText}`;
    }
    if (item.type === "scroll_fire") {
        const dmg = item.fireDamage ?? 12;
        const rad = item.fireRadius ?? 3;
        return `周囲（半径${rad}マス）の敵に ${dmg} ダメージを与えます。`;
    }
    if (item.type === "staff_lightning") {
        const dmg = item.damage ?? 20;
        const rng = item.range ?? 6;
        return `向いている方向へ最大${rng}マス稲妻を飛ばし、最初に当たった敵に ${dmg} ダメージを与えます。`;
    }
    if (item.type === "staff_knockback") {
        const rng = item.range ?? 5;
        const push = item.pushDistance ?? 3;
        const bump = item.bumpDamage ?? 6;
        return `向いている方向へ最大${rng}マス突風を飛ばし、当たった敵を最大${push}マス吹き飛ばします（障害物衝突で ${bump} ダメージ）。`;
    }
    return "アイテムを使用します。";
}

function getActiveFusionTarget() {
    if (selectedEquippedSlot === "weapon") {
        return { source: "equipped", slot: "weapon", item: player.weapon };
    }
    if (selectedEquippedSlot === "shield") {
        return { source: "equipped", slot: "shield", item: player.shield };
    }
    if (selectedItemIndex !== null && inventory[selectedItemIndex]) {
        return { source: "inventory", index: selectedItemIndex, item: inventory[selectedItemIndex] };
    }
    return null;
}

function findFusionMaterial() {
    const target = getActiveFusionTarget();
    const baseItem = target?.item;
    if (!baseItem || (baseItem.type !== "weapon" && baseItem.type !== "shield")) {
        return null;
    }

    for (let i = 0; i < inventory.length; i++) {
        if (target.source === "inventory" && i === target.index) continue;
        const cand = inventory[i];
        if (cand && cand.type === baseItem.type) {
            return { source: "inventory", index: i, item: cand };
        }
    }

    const groundIdx = items.findIndex(
        it => it && it.x === player.x && it.y === player.y && it.type === baseItem.type
    );
    if (groundIdx !== -1) {
        return { source: "ground", index: groundIdx, item: items[groundIdx] };
    }

    return null;
}

function fuseSelectedEquipment() {
    if (isAnimating || isGameOver || isShopOpen || player.hp <= 0) return;
    const target = getActiveFusionTarget();
    const baseItem = target?.item;
    if (!baseItem || (baseItem.type !== "weapon" && baseItem.type !== "shield")) {
        logMessage("合成できる装備ではありません。");
        return;
    }

    const mat = findFusionMaterial();
    if (!mat) {
        logMessage("素材にできる同じ種類の装備（ポーチまたは足元）がありません。");
        return;
    }

    syncEquipmentName(baseItem);
    syncEquipmentName(mat.item);

    const maxPlus = getMaxPlusForFloor(currentFloor);
    const oldPlus = baseItem.plus ?? 0;
    const matPlus = mat.item.plus ?? 0;
    const inheritedPlus = 1 + matPlus;
    const nextPlus = Math.min(maxPlus, oldPlus + inheritedPlus);
    const actualGainedPlus = nextPlus - oldPlus;

    let inheritedAffixName = null;
    if (!baseItem.affix && mat.item.affix) {
        baseItem.affix = { ...mat.item.affix };
        baseItem.color = "#ffd700";
        inheritedAffixName = baseItem.affix.name;
    }

    baseItem.plus = nextPlus;
    syncEquipmentName(baseItem);

    if (mat.source === "inventory") {
        inventory.splice(mat.index, 1);
    } else {
        items.splice(mat.index, 1);
    }

    logMessage(`${mat.item.name}を素材に${baseItem.baseName}を合成！（強化値 +${actualGainedPlus} → ${baseItem.name}）`);
    if (inheritedAffixName) {
        logMessage(`→ 素材から異名「${inheritedAffixName}」を引き継いだ！`);
    } else if (oldPlus + inheritedPlus > maxPlus) {
        logMessage(`→ この階層の強化上限（+${maxPlus}）に達した。`);
    }

    selectedEquippedSlot = null;
    selectedItemIndex = null;

    updateUI();
    advanceTurn();
}

function fuseEquippedSlot(slot) {
    if (isAnimating || isGameOver || isShopOpen || player.hp <= 0) return;
    const eq = slot === "weapon" ? player.weapon : player.shield;
    if (!eq) {
        logMessage(slot === "weapon" ? "武器を装備していない。" : "盾を装備していない。");
        return;
    }
    selectedItemIndex = null;
    selectedEquippedSlot = slot;
    fuseSelectedEquipment();
}

function awardMonsterGold(monster) {
    const dropGold = rollMonsterGold(monster, currentFloor);
    if (dropGold > 0) {
        gainGold(dropGold, logMessage);
    }
}

function dealMeleeDamageToMonster(targetMonster) {
    let dmg = getTotalAtk();
    let isCrit = false;

    if (player.weapon && player.weapon.affix && player.weapon.affix.id === "critical") {
        if (ROT.RNG.getUniform() < 0.25) {
            dmg = Math.max(1, Math.ceil(dmg * 1.5));
            isCrit = true;
        }
    }

    const actualDamageDealt = Math.min(targetMonster.hp, dmg);
    targetMonster.hp -= dmg;

    if (targetMonster.hp <= 0) {
        const mIndex = monsters.indexOf(targetMonster);
        if (mIndex !== -1) monsters.splice(mIndex, 1);

        if (isCrit) {
            logMessage(`会心の一撃！ ${targetMonster.name}に ${dmg} のダメージを与えて倒した！ EXP +${targetMonster.exp}`);
        } else {
            logMessage(`${targetMonster.name}を倒した！ EXP +${targetMonster.exp}`);
        }
        gainExp(targetMonster.exp, logMessage);
        awardMonsterGold(targetMonster);
    } else {
        if (isCrit) {
            logMessage(`会心の一撃！ ${targetMonster.name}に ${dmg} のダメージ！`);
        } else {
            logMessage(`${targetMonster.name}に ${dmg} のダメージ！`);
        }
    }

    if (player.hp > 0 && actualDamageDealt > 0 && player.weapon && player.weapon.affix && player.weapon.affix.id === "vampiric") {
        const heal = Math.max(1, Math.floor(actualDamageDealt * 0.15));
        const beforeHp = player.hp;
        player.hp = Math.min(player.maxHp, player.hp + heal);
        const actualHeal = Math.floor(player.hp) - Math.floor(beforeHp);
        if (actualHeal > 0) {
            logMessage(`→ 吸血の武器が発動！ HPが ${actualHeal} 回復した！`);
        }
    }
}

function selectEquippedSlot(slot) {
    if (isAnimating || isGameOver || isShopOpen || player.hp <= 0) return;
    const eq = slot === "weapon" ? player.weapon : player.shield;
    if (!eq) return;

    selectedItemIndex = null;
    selectedEquippedSlot = selectedEquippedSlot === slot ? null : slot;
    updateUI();
}

function selectItem(index) {
    if (isAnimating || isGameOver || isShopOpen || player.hp <= 0) return;
    if (index < 0 || index >= inventory.length) {
        logMessage("その番号のアイテムはありません。");
        return;
    }
    selectedEquippedSlot = null;
    selectedItemIndex = index;
    updateUI();
}

function clearSelectedItem() {
    selectedItemIndex = null;
    selectedEquippedSlot = null;
    updateUI();
}

function confirmSelectedItem() {
    if (selectedEquippedSlot) {
        selectedEquippedSlot = null;
        updateUI();
        return;
    }
    if (selectedItemIndex === null) return;
    const idx = selectedItemIndex;
    selectedItemIndex = null;
    executeItem(idx);
}

function renderAll() {
    updateExplored();
    mainDisplay.clear();
    miniDisplay.clear();

    let halfW = Math.floor(VIEW_WIDTH / 2);
    let halfH = Math.floor(VIEW_HEIGHT / 2);

    for (let vy = 0; vy < VIEW_HEIGHT; vy++) {
        for (let vx = 0; vx < VIEW_WIDTH; vx++) {
            let mx = player.x - halfW + vx;
            let my = player.y - halfH + vy;
            let key = `${mx},${my}`;

            if (mx < 0 || mx >= currentMapSize || my < 0 || my >= currentMapSize) {
                mainDisplay.draw(vx, vy, "#", "#333", "#000");
                continue;
            }

            if (!explored[key]) {
                mainDisplay.draw(vx, vy, " ", "#000", "#000");
                continue;
            }

            if (mapData[key] === "#") {
                mainDisplay.draw(vx, vy, "#", "#666", "#111");
            } else {
                mainDisplay.draw(vx, vy, ".", "#888", "#000");
            }

            if (stairsPos && mx === stairsPos.x && my === stairsPos.y) {
                mainDisplay.draw(vx, vy, ">", "#0ff", "#000");
            }

            let item = items.find(i => i.x === mx && i.y === my);
            if (item) {
                mainDisplay.draw(vx, vy, item.char, item.color, "#000");
            }

            if (shopKeeper && mx === shopKeeper.x && my === shopKeeper.y) {
                mainDisplay.draw(vx, vy, shopKeeper.char, shopKeeper.color, "#221a00");
            }

            let monster = monsters.find(m => m.x === mx && m.y === my);
            if (monster) {
                mainDisplay.draw(vx, vy, monster.char, monster.color, "#000");
            }

            if (mx === player.x && my === player.y) {
                mainDisplay.draw(vx, vy, player.char, player.color, "#000");
            }
        }
    }

    miniDisplay.setOptions({
        width: currentMapSize,
        height: currentMapSize,
        fontSize: currentMapSize >= 70 ? 3 : 4
    });

    for (let y = 0; y < currentMapSize; y++) {
        for (let x = 0; x < currentMapSize; x++) {
            let key = `${x},${y}`;
            if (!explored[key]) continue;

            if (mapData[key] === "#") {
                miniDisplay.draw(x, y, " ", "#000", "#444");
            } else {
                miniDisplay.draw(x, y, " ", "#000", "#112244");
            }

            if (stairsPos && x === stairsPos.x && y === stairsPos.y) {
                miniDisplay.draw(x, y, ">", "#0ff", "#112244");
            }

            if (shopKeeper && x === shopKeeper.x && y === shopKeeper.y) {
                miniDisplay.draw(x, y, "S", "#ffd700", "#112244");
            }

            let item = items.find(i => i.x === x && i.y === y);
            if (item) {
                miniDisplay.draw(x, y, "・", item.type === "gold" ? "#ffd700" : "#0f0", "#112244");
            }

            let monster = monsters.find(m => m.x === x && m.y === y);
            if (monster) {
                let dist = Math.max(Math.abs(monster.x - player.x), Math.abs(monster.y - player.y));
                if (dist <= 6) {
                    miniDisplay.draw(x, y, "●", "#f00", "#112244");
                }
            }

            if (x === player.x && y === player.y) {
                miniDisplay.draw(x, y, "@", "#ff0", "#112244");
            }
        }
    }

    renderSpriteOverlay({
        mainDisplay,
        viewWidth: VIEW_WIDTH,
        viewHeight: VIEW_HEIGHT,
        currentMapSize,
        mapData,
        explored,
        player,
        stairsPos,
        items,
        shopKeeper,
        monsters
    });
}

function playBeamEffect(cells, char = "*", fg = "#ff0", bg = "#332200", durationMs = 120) {
    isAnimating = true;
    renderAll();

    const halfW = Math.floor(VIEW_WIDTH / 2);
    const halfH = Math.floor(VIEW_HEIGHT / 2);

    for (const { x, y } of cells) {
        const vx = x - player.x + halfW;
        const vy = y - player.y + halfH;
        if (vx >= 0 && vx < VIEW_WIDTH && vy >= 0 && vy < VIEW_HEIGHT) {
            mainDisplay.draw(vx, vy, char, fg, bg);
        }
    }

    setTimeout(() => {
        isAnimating = false;
        renderAll();
    }, durationMs);
}

function removeDefeatedMonsters() {
    const defeated = monsters.filter(m => m.hp <= 0);
    defeated.forEach(m => {
        gainExp(m.exp, logMessage);
        awardMonsterGold(m);
    });

    for (let i = monsters.length - 1; i >= 0; i--) {
        if (monsters[i].hp <= 0) {
            monsters.splice(i, 1);
        }
    }
}

function consumeStaffCharge(item, index) {
    if (typeof item.charges === "number") {
        item.charges -= 1;
        if (item.charges <= 0) {
            logMessage(`${item.name}の回数がなくなり、砕け散った！`);
            inventory.splice(index, 1);
        } else {
            logMessage(`（${item.name}の残り回数: ${item.charges}）`);
        }
    } else {
        inventory.splice(index, 1);
    }
}

function updateUI() {
    ensureGoldDisplay();
    ensureShopUI();
    ensureEquipFuseButtons();

    document.getElementById("floor").innerText = currentFloor;
    document.getElementById("player-lv").innerText = player.lv;
    document.getElementById("player-exp").innerText = Math.floor(player.exp);
    document.getElementById("player-nextexp").innerText = player.nextExp;
    document.getElementById("player-hp").innerText = Math.floor(player.hp);
    document.getElementById("player-maxhp").innerText = player.maxHp;

    document.getElementById("player-belly").innerText = Math.floor(player.belly);
    document.getElementById("player-maxbelly").innerText = player.maxBelly;

    document.getElementById("player-atk").innerText = getTotalAtk();
    document.getElementById("player-def").innerText = getTotalDef();

    const gEl = document.getElementById("player-gold");
    if (gEl) {
        gEl.innerText = Math.floor(player.gold);
    }

    if (shopTriggerBtnEl) {
        const hasShop = Boolean(shopKeeper);
        shopTriggerBtnEl.style.display = hasShop ? "inline-block" : "none";
        const near = isNearShopKeeper();
        shopTriggerBtnEl.disabled = !hasShop || !near;
        shopTriggerBtnEl.style.opacity = near ? "1" : "0.55";
    }

    let dirChar = "↓";
    let dx = player.dirX;
    let dy = player.dirY;
    if (dx === 0 && dy === -1) dirChar = "↑ (上)";
    else if (dx === 0 && dy === 1) dirChar = "↓ (下)";
    else if (dx === -1 && dy === 0) dirChar = "← (左)";
    else if (dx === 1 && dy === 0) dirChar = "→ (右)";
    else if (dx === -1 && dy === -1) dirChar = "↖ (左上)";
    else if (dx === 1 && dy === -1) dirChar = "↗ (右上)";
    else if (dx === -1 && dy === 1) dirChar = "↙ (左下)";
    else if (dx === 1 && dy === 1) dirChar = "↘ (右下)";
    document.getElementById("player-dir").innerText = dirChar;

    let bufEl = document.getElementById("input-buffer-display");
    if (inputBuffer.length > 0) {
        bufEl.innerText = inputBuffer + "_";
        bufEl.style.color = "#ff0";
    } else {
        bufEl.innerText = "-";
        bufEl.style.color = "#888";
    }

    let wEl = document.getElementById("eq-weapon");
    let wBtn = document.getElementById("unequip-weapon-btn");
    if (player.weapon) {
        syncEquipmentName(player.weapon);
        wEl.innerText = `${player.weapon.name} (+${player.weapon.power})`;
        wEl.style.color = player.weapon.affix ? "#ffd700" : "#8cf";
        wEl.style.cursor = "pointer";
        wEl.style.textDecoration = selectedEquippedSlot === "weapon" ? "underline" : "none";
        wEl.onclick = () => selectEquippedSlot("weapon");
        if (wBtn) wBtn.style.display = "inline-block";
    } else {
        if (selectedEquippedSlot === "weapon") selectedEquippedSlot = null;
        wEl.innerText = "なし";
        wEl.style.color = "#aaa";
        wEl.style.cursor = "default";
        wEl.style.textDecoration = "none";
        wEl.onclick = null;
        if (wBtn) wBtn.style.display = "none";
    }

    if (weaponFuseBtnEl) {
        if (player.weapon) {
            weaponFuseBtnEl.style.display = "inline-block";
            const prevSlot = selectedEquippedSlot;
            const prevIdx = selectedItemIndex;
            selectedItemIndex = null;
            selectedEquippedSlot = "weapon";
            const canFuseW = Boolean(findFusionMaterial());
            selectedEquippedSlot = prevSlot;
            selectedItemIndex = prevIdx;

            weaponFuseBtnEl.disabled = !canFuseW;
            weaponFuseBtnEl.style.opacity = canFuseW ? "1" : "0.45";
        } else {
            weaponFuseBtnEl.style.display = "none";
        }
    }

    let sEl = document.getElementById("eq-shield");
    let sBtn = document.getElementById("unequip-shield-btn");
    if (player.shield) {
        syncEquipmentName(player.shield);
        sEl.innerText = `${player.shield.name} (+${player.shield.power})`;
        sEl.style.color = player.shield.affix ? "#ffd700" : "#8cf";
        sEl.style.cursor = "pointer";
        sEl.style.textDecoration = selectedEquippedSlot === "shield" ? "underline" : "none";
        sEl.onclick = () => selectEquippedSlot("shield");
        if (sBtn) sBtn.style.display = "inline-block";
    } else {
        if (selectedEquippedSlot === "shield") selectedEquippedSlot = null;
        sEl.innerText = "なし";
        sEl.style.color = "#aaa";
        sEl.style.cursor = "default";
        sEl.style.textDecoration = "none";
        sEl.onclick = null;
        if (sBtn) sBtn.style.display = "none";
    }

    if (shieldFuseBtnEl) {
        if (player.shield) {
            shieldFuseBtnEl.style.display = "inline-block";
            const prevSlot = selectedEquippedSlot;
            const prevIdx = selectedItemIndex;
            selectedItemIndex = null;
            selectedEquippedSlot = "shield";
            const canFuseS = Boolean(findFusionMaterial());
            selectedEquippedSlot = prevSlot;
            selectedItemIndex = prevIdx;

            shieldFuseBtnEl.disabled = !canFuseS;
            shieldFuseBtnEl.style.opacity = canFuseS ? "1" : "0.45";
        } else {
            shieldFuseBtnEl.style.display = "none";
        }
    }

    document.getElementById("inv-count").innerText = inventory.length;
    document.getElementById("inv-max").innerText = MAX_INVENTORY;

    if (selectedItemIndex !== null && (selectedItemIndex < 0 || selectedItemIndex >= inventory.length)) {
        selectedItemIndex = null;
    }

    let invListEl = document.getElementById("inventory-list");
    invListEl.innerHTML = "";

    if (inventory.length === 0) {
        invListEl.innerHTML = "<span style='color: #666;'>（空っぽ）</span>";
    } else {
        inventory.forEach((item, index) => {
            if (item.type === "weapon" || item.type === "shield") {
                syncEquipmentName(item);
            }

            let itemDiv = document.createElement("div");
            itemDiv.className = "inventory-row" + (index === selectedItemIndex ? " selected" : "");

            let numStr = String(index + 1).padStart(2, "0");
            let label = item.name;
            if (typeof item.charges === "number") {
                label += `(${item.charges})`;
            }

            let nameSpan = document.createElement("span");
            nameSpan.style.cursor = "pointer";
            if (item.affix) {
                nameSpan.style.color = "#ffd700";
            }
            nameSpan.innerText = `${numStr}: ${label}`;
            nameSpan.onclick = () => selectItem(index);

            let dropBtn = document.createElement("button");
            dropBtn.innerText = "捨";
            dropBtn.style.fontSize = "10px";
            dropBtn.style.cursor = "pointer";
            dropBtn.style.backgroundColor = "#333";
            dropBtn.style.color = "#ccc";
            dropBtn.style.border = "1px solid #666";
            dropBtn.onclick = (e) => {
                e.stopPropagation();
                if (selectedItemIndex === index) selectedItemIndex = null;
                else if (selectedItemIndex !== null && index < selectedItemIndex) selectedItemIndex--;
                dropItem(index);
            };

            itemDiv.appendChild(nameSpan);
            itemDiv.appendChild(dropBtn);
            invListEl.appendChild(itemDiv);
        });
    }

    const selBoxEl = document.getElementById("selected-item-box");
    const selNameEl = document.getElementById("selected-item-name");
    const selDescEl = document.getElementById("selected-item-desc");
    const fuseBtn = ensureFuseButton();
    const activeTarget = getActiveFusionTarget();

    if (selBoxEl && selNameEl && selDescEl) {
        if (!isGameOver && !isShopOpen && activeTarget && activeTarget.item) {
            const target = activeTarget.item;
            if (target.type === "weapon" || target.type === "shield") {
                syncEquipmentName(target);
            }
            const chargeText = typeof target.charges === "number" ? ` [残り${target.charges}回]` : "";
            const eqTag = activeTarget.source === "equipped" ? " [装備中]" : "";
            selNameEl.innerText = `${target.name}${eqTag}${chargeText}`;
            selDescEl.innerText = getItemDescription(target);

            if (fuseBtn) {
                const canFuse = Boolean(findFusionMaterial());
                fuseBtn.style.display = (target.type === "weapon" || target.type === "shield") ? "inline-block" : "none";
                fuseBtn.disabled = !canFuse;
                fuseBtn.style.opacity = canFuse ? "1" : "0.45";
            }

            selBoxEl.classList.remove("hidden");
        } else {
            selBoxEl.classList.add("hidden");
            selNameEl.innerText = "";
            selDescEl.innerText = "";
            if (fuseBtn) fuseBtn.style.display = "none";
        }
    }
}

function swingAttack() {
    if (!isGameStarted || isAnimating || isGameOver || isShopOpen || player.hp <= 0) return;

    const targetX = player.x + player.dirX;
    const targetY = player.y + player.dirY;
    const targetMonster = monsters.find(m => m.x === targetX && m.y === targetY);

    if (targetMonster) {
        dealMeleeDamageToMonster(targetMonster);
    } else {
        logMessage("向いている方向に攻撃を振ったが、敵はいなかった。");
    }

    updateUI();
    advanceTurn();
}

function unequipItem(slot) {
    if (isAnimating || isGameOver || isShopOpen || player.hp <= 0) return;

    if (inventory.length >= MAX_INVENTORY) {
        logMessage("ポーチがいっぱいで装備を外せない！（上限20個）");
        return;
    }

    if (slot === "weapon") {
        if (!player.weapon) {
            logMessage("武器を装備していない。");
            return;
        }
        const removed = player.weapon;
        syncEquipmentName(removed);
        player.weapon = null;
        inventory.push(removed);
        logMessage(`${removed.name}を外した。 攻撃力が ${getTotalAtk()} になった。`);
        updateUI();
        advanceTurn();
    } else if (slot === "shield") {
        if (!player.shield) {
            logMessage("盾を装備していない。");
            return;
        }
        const removed = player.shield;
        syncEquipmentName(removed);
        player.shield = null;
        inventory.push(removed);
        logMessage(`${removed.name}を外した。 防御力が ${getTotalDef()} になった。`);
        updateUI();
        advanceTurn();
    }
}

function dropItem(index) {
    if (isAnimating || isGameOver || isShopOpen || player.hp <= 0) return;
    if (index < 0 || index >= inventory.length) return;

    let hasItem = items.some(i => i.x === player.x && i.y === player.y);
    let onStairs = stairsPos && (player.x === stairsPos.x && player.y === stairsPos.y);
    let onShop = shopKeeper && (player.x === shopKeeper.x && player.y === shopKeeper.y);
    if (hasItem || onStairs || onShop) {
        logMessage("ここにはアイテムを置けない！");
        return;
    }

    let dropped = inventory.splice(index, 1)[0];
    if (dropped.type === "weapon" || dropped.type === "shield") {
        syncEquipmentName(dropped);
    }
    dropped.x = player.x;
    dropped.y = player.y;
    items.push(dropped);

    logMessage(`${dropped.name}を足元に置いた。`);
    updateUI();
    advanceTurn();
}

function executeItem(index) {
    if (isAnimating || isGameOver || isShopOpen || player.hp <= 0) return;
    if (index < 0 || index >= inventory.length) return;

    let item = inventory[index];

    if (item.type === "heal") {
        let healAmount = item.healAmount ?? 15;
        let oldHp = player.hp;
        player.hp = Math.min(player.maxHp, player.hp + healAmount);
        let actualHeal = Math.floor(player.hp) - Math.floor(oldHp);

        logMessage(`${item.name}を使った！ HPが ${actualHeal} 回復した！`);
        inventory.splice(index, 1);
        updateUI();
        advanceTurn();
    } else if (item.type === "weapon") {
        syncEquipmentName(item);
        let oldWeapon = player.weapon;
        if (oldWeapon) syncEquipmentName(oldWeapon);
        player.weapon = item;
        inventory.splice(index, 1);
        if (oldWeapon) inventory.push(oldWeapon);

        logMessage(`${item.name}を装備した！ 攻撃力が ${getTotalAtk()} になった！`);
        updateUI();
        advanceTurn();
    } else if (item.type === "shield") {
        syncEquipmentName(item);
        let oldShield = player.shield;
        if (oldShield) syncEquipmentName(oldShield);
        player.shield = item;
        inventory.splice(index, 1);
        if (oldShield) inventory.push(oldShield);

        logMessage(`${item.name}を装備した！ 防御力が ${getTotalDef()} になった！`);
        updateUI();
        advanceTurn();
    } else if (item.type === "scroll_fire") {
        let fireDamage = item.fireDamage ?? 12;
        let fireRadius = item.fireRadius ?? 3;
        let hitCount = 0;

        logMessage(`${item.name}を読んだ！ 周囲に炎が炸裂！（威力 ${fireDamage}）`);

        monsters.forEach(m => {
            let dist = Math.max(Math.abs(m.x - player.x), Math.abs(m.y - player.y));
            if (dist <= fireRadius) {
                m.hp -= fireDamage;
                hitCount++;
                if (m.hp > 0) {
                    logMessage(`→ ${m.name}に ${fireDamage} のダメージ！（残りHP: ${m.hp}）`);
                } else {
                    logMessage(`→ ${m.name}に ${fireDamage} のダメージを与えて倒した！ EXP +${m.exp}`);
                }
            }
        });

        removeDefeatedMonsters();

        if (hitCount === 0) {
            logMessage("周囲に敵はいなかった。");
        }

        inventory.splice(index, 1);
        updateUI();
        advanceTurn();
    } else if (item.type === "food") {
        let restoreAmount = item.restoreAmount ?? 40;
        let actualRestore = restoreBelly(restoreAmount);

        logMessage(`${item.name}を食べた！ 満腹度が ${actualRestore} 回復した！`);
        inventory.splice(index, 1);
        updateUI();
        advanceTurn();
    } else if (item.type === "staff_lightning") {
        const range = item.range ?? 6;
        const damage = item.damage ?? 20;
        const beamCells = [];
        let cx = player.x;
        let cy = player.y;
        let hitMonster = null;

        for (let step = 1; step <= range; step++) {
            cx += player.dirX;
            cy += player.dirY;
            const key = `${cx},${cy}`;
            if (cx < 0 || cx >= currentMapSize || cy < 0 || cy >= currentMapSize || mapData[key] === "#") {
                break;
            }
            beamCells.push({ x: cx, y: cy });

            const found = monsters.find(m => m.x === cx && m.y === cy);
            if (found) {
                hitMonster = found;
                break;
            }
        }

        logMessage(`${item.name}を振った！ 稲妻が走る！（威力 ${damage}）`);

        if (hitMonster) {
            hitMonster.hp -= damage;
            if (hitMonster.hp <= 0) {
                logMessage(`→ ${hitMonster.name}に ${damage} のダメージを与えて倒した！ EXP +${hitMonster.exp}`);
            } else {
                logMessage(`→ ${hitMonster.name}に ${damage} のダメージ！（残りHP: ${hitMonster.hp}）`);
            }
            removeDefeatedMonsters();
        } else {
            logMessage("→ 稲妻は空を切った。");
        }

        consumeStaffCharge(item, index);
        updateUI();
        advanceTurn();
        if (beamCells.length > 0) {
            playBeamEffect(beamCells, "✦", "#8ff", "#113344", 130);
        }
    } else if (item.type === "staff_knockback") {
        const range = item.range ?? 5;
        const pushDistance = item.pushDistance ?? 3;
        const bumpDamage = item.bumpDamage ?? 6;
        const beamCells = [];
        let cx = player.x;
        let cy = player.y;
        let target = null;

        for (let step = 1; step <= range; step++) {
            cx += player.dirX;
            cy += player.dirY;
            const key = `${cx},${cy}`;
            if (cx < 0 || cx >= currentMapSize || cy < 0 || cy >= currentMapSize || mapData[key] === "#") {
                break;
            }
            beamCells.push({ x: cx, y: cy });

            const found = monsters.find(m => m.x === cx && m.y === cy);
            if (found) {
                target = found;
                break;
            }
        }

        logMessage(`${item.name}を振った！ 突風が吹き抜ける！`);

        if (target) {
            let pushed = 0;
            let hitObstacle = false;

            for (let p = 1; p <= pushDistance; p++) {
                const nextX = target.x + player.dirX;
                const nextY = target.y + player.dirY;
                const nextKey = `${nextX},${nextY}`;

                const blockedByMonster = monsters.some(m => m !== target && m.x === nextX && m.y === nextY);
                const blockedByPlayer = (player.x === nextX && player.y === nextY);
                const blockedByWall = (
                    nextX < 0 || nextX >= currentMapSize ||
                    nextY < 0 || nextY >= currentMapSize ||
                    mapData[nextKey] === "#"
                );

                if (blockedByWall || blockedByMonster || blockedByPlayer) {
                    hitObstacle = true;
                    break;
                }

                target.x = nextX;
                target.y = nextY;
                pushed++;
            }

            if (pushed > 0) {
                logMessage(`→ ${target.name}を ${pushed} マス吹き飛ばした！`);
            }
            if (hitObstacle) {
                target.hp -= bumpDamage;
                if (target.hp <= 0) {
                    logMessage(`→ 衝突の衝撃で ${target.name}を倒した！ EXP +${target.exp}`);
                } else {
                    logMessage(`→ 衝突して ${target.name}に ${bumpDamage} のダメージ！（残りHP: ${target.hp}）`);
                }
                removeDefeatedMonsters();
            } else if (pushed === 0) {
                logMessage(`→ ${target.name}は動かなかった。`);
            }
        } else {
            logMessage("→ 突風は誰にも当たらなかった。");
        }

        consumeStaffCharge(item, index);
        updateUI();
        advanceTurn();
        if (beamCells.length > 0) {
            playBeamEffect(beamCells, "»", "#fa0", "#332200", 120);
        }
    }
}

function initGame() {
    turnCount = 0;
    inputBuffer = "";
    selectedItemIndex = null;
    selectedEquippedSlot = null;
    isGameOver = false;
    closeShopModal();
    if (gameoverBoxEl) {
        gameoverBoxEl.classList.add("hidden");
    }
    recordReachedFloor(currentFloor);
    generateNewFloor();
    if (shopKeeper) {
        logMessage(`このフロアに行商人（${shopKeeper.char}）がいるようだ！`);
    }
    updateUI();
    renderAll();
}

updateBestFloorDisplay();

initSpriteLoader(() => {
    if (isGameStarted) {
        updateUI();
        renderAll();
    }
});

startGameBtn.addEventListener("click", showGameScreen);
openHelpBtn.addEventListener("click", showTitleScreen);
document.getElementById("return-title-btn").addEventListener("click", showTitleScreen);

document.getElementById("unequip-weapon-btn").addEventListener("click", () => unequipItem("weapon"));
document.getElementById("unequip-shield-btn").addEventListener("click", () => unequipItem("shield"));
document.getElementById("confirm-use-btn").addEventListener("click", confirmSelectedItem);
document.getElementById("cancel-select-btn").addEventListener("click", clearSelectedItem);
document.getElementById("swing-attack-btn").addEventListener("click", swingAttack);

function advanceTurn() {
    if (isGameOver) return;
    turnCount++;

    decreaseBelly(0.05, logMessage, () => {
        triggerGameOver();
    });
    if (isGameOver || player.hp <= 0) return;

    applyNaturalRegen();

    updateMonsters(
        logMessage,
        updateUI,
        triggerGameOver
    );
    if (isGameOver || player.hp <= 0) return;

    if (turnCount % 15 === 0 && monsters.length < 12) {
        spawnMonster();
    }
    updateUI();
    renderAll();
}

window.addEventListener("keydown", function(e) {
    const activeTag = document.activeElement?.tagName;
    if (activeTag === "INPUT" || activeTag === "TEXTAREA") {
        if (e.key === "Escape") {
            document.activeElement.blur();
        }
        return;
    }

    if (!isGameStarted) {
        if (e.keyCode === 13 || e.keyCode === 32) {
            e.preventDefault();
            showGameScreen();
        }
        return;
    }

    if (isAnimating) return;

    let code = e.keyCode;
    let key = e.key.toLowerCase();

    if (isGameOver || player.hp <= 0) {
        if (code === 13 || key === "k") {
            e.preventDefault();
            showTitleScreen();
        }
        return;
    }

    if (isShopOpen) {
        if (code === 27 || key === "b") {
            e.preventDefault();
            closeShopModal();
        }
        return;
    }

    if (key === "b") {
        e.preventDefault();
        openShopModal();
        return;
    }

    if (code === 13) {
        if (selectedItemIndex !== null || selectedEquippedSlot !== null) {
            e.preventDefault();
            confirmSelectedItem();
            return;
        }
        if (stairsPos && player.x === stairsPos.x && player.y === stairsPos.y) {
            const nextFloor = goToNextFloor();
            recordReachedFloor(nextFloor);
            logMessage(`== 階段を降りて ${nextFloor}階 に進んだ ==`);
            initGame();
        } else {
            logMessage("ここには階段がない。");
        }
        return;
    }

    if (key >= "0" && key <= "9") {
        inputBuffer += key;
        updateUI();

        if (inputBuffer.length === 2) {
            let itemIndex = parseInt(inputBuffer, 10) - 1;
            inputBuffer = "";
            selectItem(itemIndex);
        }
        return;
    } else {
        if (inputBuffer.length > 0) {
            inputBuffer = "";
            updateUI();
        }
    }

    if (key === "f") {
        e.preventDefault();
        fuseEquippedSlot("weapon");
        return;
    }

    if (key === "g") {
        e.preventDefault();
        fuseEquippedSlot("shield");
        return;
    }

    if (selectedItemIndex !== null || selectedEquippedSlot !== null) {
        if (key === "k") {
            e.preventDefault();
            confirmSelectedItem();
            return;
        }
        if (code === 27) {
            e.preventDefault();
            clearSelectedItem();
            return;
        }
    }

    if (key === "k") {
        e.preventDefault();
        swingAttack();
        return;
    }

    let dx = 0;
    let dy = 0;

    if (key === "w") { dx = 0; dy = -1; }
    else if (key === "s" || key === "x") { dx = 0; dy = 1; }
    else if (key === "a") { dx = -1; dy = 0; }
    else if (key === "d") { dx = 1; dy = 0; }
    else if (key === "q") { dx = -1; dy = -1; }
    else if (key === "e") { dx = 1; dy = -1; }
    else if (key === "z") { dx = -1; dy = 1; }
    else if (key === "c") { dx = 1; dy = 1; }
    else if (code === 32 || code === 190) {
        e.preventDefault();
        logMessage("その場で足踏みした。（1ターン経過）");
        advanceTurn();
        return;
    }
    else if (code === 38) { dx = 0; dy = -1; }
    else if (code === 40) { dx = 0; dy = 1; }
    else if (code === 37) { dx = -1; dy = 0; }
    else if (code === 39) { dx = 1; dy = 0; }

    if (dx === 0 && dy === 0) return;

    if (e.shiftKey) {
        e.preventDefault();
        player.dirX = dx;
        player.dirY = dy;
        logMessage("方向を変えた。");
        updateUI();
        renderAll();
        return;
    }

    player.dirX = dx;
    player.dirY = dy;

    if (dx !== 0 && dy !== 0) {
        let side1Key = `${player.x + dx},${player.y}`;
        let side2Key = `${player.x},${player.y + dy}`;
        if (mapData[side1Key] === "#" || mapData[side2Key] === "#") {
            logMessage("壁が邪魔してそちらには進めない。");
            return;
        }
    }

    let newX = player.x + dx;
    let newY = player.y + dy;
    let newKey = `${newX},${newY}`;

    if (shopKeeper && shopKeeper.x === newX && shopKeeper.y === newY) {
        if (!isShopOpen) {
            openShopModal();
            return;
        }
    }

    let targetMonster = monsters.find(m => m.x === newX && m.y === newY);
    if (targetMonster) {
        dealMeleeDamageToMonster(targetMonster);
        updateUI();
        advanceTurn();
        return;
    }

    if (mapData[newKey] === ".") {
        player.x = newX;
        player.y = newY;

        if (stairsPos && player.x === stairsPos.x && player.y === stairsPos.y) {
            logMessage("階段を見つけた！ [Enter]キーで次の階へ降りる。");
        }

        let itemIdx = items.findIndex(i => i.x === player.x && i.y === player.y);
        if (itemIdx !== -1) {
            let pickedItem = items[itemIdx];
            if (pickedItem.type === "gold") {
                items.splice(itemIdx, 1);
                gainGold(pickedItem.amount ?? 10, logMessage);
                updateUI();
            } else if (inventory.length < MAX_INVENTORY) {
                items.splice(itemIdx, 1);
                if (pickedItem.type === "weapon" || pickedItem.type === "shield") {
                    syncEquipmentName(pickedItem);
                }
                inventory.push(pickedItem);
                logMessage(`${pickedItem.name}を拾ってポーチに入れた！`);
                updateUI();
            } else {
                logMessage("ポーチがいっぱいで拾えない！（上限20個）");
            }
        }

        advanceTurn();
    } else {
        updateUI();
        renderAll();
    }
});