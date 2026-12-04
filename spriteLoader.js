export const SPRITE_PATHS = {
    // 地形
    wall: "./assets/wall.png",
    floor: "./assets/yuka.png",
    stairs: "./assets/kaidan.png",

    // プレイヤー
    player: "./assets/player.jpg",
    player_down: "",
    player_up: "",
    player_left: "",
    player_right: "",
    player_up_left: "",
    player_up_right: "",

    // キャラクター・モンスター
    shop: "./assets/syounin.jpg",
    goblin: "./assets/goblin.jpg",
    orc: "./assets/o-ku.jpg",
    dragon: "./assets/dragon.jpg",

    // アイテム・装備
    gold: "./assets/coin.png",
    weapon: "./assets/ken.png",
    shield: "./assets/tate.webp",
    scroll: "./assets/makimono.webp",
    staff: "./assets/tue.jpg",
    heal: "./assets/kaihuku.webp",
    food: "./assets/niku.webp"
};

const spriteImages = {};
const spriteReady = {};

let boardContainerEl = null;
let spriteOverlayCanvas = null;
let spriteCtx = null;

export function initSpriteLoader(onAnyLoad) {
    Object.entries(SPRITE_PATHS).forEach(([key, path]) => {
        const img = new Image();
        spriteReady[key] = false;
        spriteImages[key] = img;

        img.onload = () => {
            spriteReady[key] = true;
            if (typeof onAnyLoad === "function") {
                onAnyLoad();
            }
        };
        img.onerror = () => {
            spriteReady[key] = false;
        };
        img.src = path;
    });
}

export function getMonsterSpriteKey(monster) {
    if (!monster) return null;
    if (monster.char === "g" || monster.name === "ゴブリン") return "goblin";
    if (monster.char === "o" || monster.name === "オーク") return "orc";
    if (monster.char === "D" || monster.name === "ドラゴン") return "dragon";
    return null;
}

export function getItemSpriteKey(item) {
    if (!item) return null;
    if (item.type === "gold") return "gold";
    if (item.type === "heal") return "heal";
    if (item.type === "food") return "food";
    if (item.type === "weapon") return "weapon";
    if (item.type === "shield") return "shield";
    if (item.type && item.type.startsWith("scroll_")) return "scroll";
    if (item.type && item.type.startsWith("staff_")) return "staff";
    return null;
}

function resolvePlayerSprite(player) {
    if (!player || player.hp <= 0) return null;
    const dx = player.dirX ?? 0;
    const dy = player.dirY ?? 1;

    // 横方向（左右・斜め左右）
    if (dx < 0) {
        if (spriteReady.player_left) return { key: "player_left", flipX: false };
        if (spriteReady.player_right) return { key: "player_right", flipX: true };
    } else if (dx > 0) {
        if (spriteReady.player_right) return { key: "player_right", flipX: false };
        if (spriteReady.player_left) return { key: "player_left", flipX: true };
    }

    // 上向き
    if (dy < 0 && spriteReady.player_up) {
        return { key: "player_up", flipX: false };
    }

    // 下向き（デフォルト）
    if (spriteReady.player_down) {
        return { key: "player_down", flipX: false };
    }

    // フォールバック
    if (spriteReady.player) {
        return { key: "player", flipX: dx > 0 };
    }
    return null;
}

export function setupSpriteOverlay(boardEl) {
    boardContainerEl = boardEl;
    if (!boardContainerEl) return;

    boardContainerEl.style.position = "relative";

    const existing = boardContainerEl.querySelector("#sprite-overlay");
    if (existing) {
        spriteOverlayCanvas = existing;
        spriteCtx = spriteOverlayCanvas.getContext("2d");
        return;
    }

    spriteOverlayCanvas = document.createElement("canvas");
    spriteOverlayCanvas.id = "sprite-overlay";
    spriteOverlayCanvas.style.position = "absolute";
    spriteOverlayCanvas.style.top = "0";
    spriteOverlayCanvas.style.left = "0";
    spriteOverlayCanvas.style.pointerEvents = "none";
    spriteOverlayCanvas.style.zIndex = "5";
    boardContainerEl.appendChild(spriteOverlayCanvas);
    spriteCtx = spriteOverlayCanvas.getContext("2d");
}

function syncOverlayCanvasSize() {
    if (!boardContainerEl || !spriteOverlayCanvas || !spriteCtx) return;
    const rotCanvas = boardContainerEl.querySelector("canvas:not(#sprite-overlay)");
    if (!rotCanvas) return;
    const rect = rotCanvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || rotCanvas.width));
    const h = Math.max(1, Math.round(rect.height || rotCanvas.height));
    if (spriteOverlayCanvas.width !== w || spriteOverlayCanvas.height !== h) {
        spriteOverlayCanvas.width = w;
        spriteOverlayCanvas.height = h;
    }
    spriteOverlayCanvas.style.width = `${w}px`;
    spriteOverlayCanvas.style.height = `${h}px`;
    spriteCtx.imageSmoothingEnabled = false;
}

export function drawSpriteAtViewCell(spriteKey, vx, vy, viewWidth, viewHeight, padRatio = 0.08, flipX = false) {
    if (!spriteCtx || !spriteKey || !spriteReady[spriteKey]) return false;
    syncOverlayCanvasSize();

    const cellW = spriteOverlayCanvas.width / viewWidth;
    const cellH = spriteOverlayCanvas.height / viewHeight;
    const padX = cellW * padRatio;
    const padY = cellH * padRatio;
    const drawX = vx * cellW + padX;
    const drawY = vy * cellH + padY;
    const drawW = cellW - padX * 2;
    const drawH = cellH - padY * 2;

    if (flipX) {
        spriteCtx.save();
        spriteCtx.translate(drawX + drawW, drawY);
        spriteCtx.scale(-1, 1);
        spriteCtx.drawImage(spriteImages[spriteKey], 0, 0, drawW, drawH);
        spriteCtx.restore();
    } else {
        spriteCtx.drawImage(spriteImages[spriteKey], drawX, drawY, drawW, drawH);
    }
    return true;
}

export function renderSpriteOverlay({
    mainDisplay,
    viewWidth,
    viewHeight,
    currentMapSize,
    mapData,
    explored,
    player,
    stairsPos,
    items,
    shopKeeper,
    monsters
}) {
    if (!spriteOverlayCanvas || !spriteCtx) return;
    syncOverlayCanvasSize();
    spriteCtx.clearRect(0, 0, spriteOverlayCanvas.width, spriteOverlayCanvas.height);

    const halfW = Math.floor(viewWidth / 2);
    const halfH = Math.floor(viewHeight / 2);

    for (let vy = 0; vy < viewHeight; vy++) {
        for (let vx = 0; vx < viewWidth; vx++) {
            const mx = player.x - halfW + vx;
            const my = player.y - halfH + vy;
            const key = `${mx},${my}`;

            if (mx < 0 || mx >= currentMapSize || my < 0 || my >= currentMapSize) continue;
            if (!explored[key]) continue;

            // 壁・床タイル
            if (mapData?.[key] === "#") {
                if (drawSpriteAtViewCell("wall", vx, vy, viewWidth, viewHeight, 0)) {
                    mainDisplay.draw(vx, vy, " ", "#000", "#000");
                }
            } else {
                if (drawSpriteAtViewCell("floor", vx, vy, viewWidth, viewHeight, 0)) {
                    mainDisplay.draw(vx, vy, " ", "#000", "#000");
                }
            }

            // 階段
            if (stairsPos && stairsPos.x === mx && stairsPos.y === my) {
                if (drawSpriteAtViewCell("stairs", vx, vy, viewWidth, viewHeight, 0.12)) {
                    mainDisplay.draw(vx, vy, " ", "#000", "#000");
                }
            }

            // アイテム
            const item = items?.find((it) => it.x === mx && it.y === my);
            if (item) {
                const itemKey = item.type === "gold"
                    ? "gold"
                    : item.type === "weapon"
                        ? "weapon"
                        : item.type === "shield"
                            ? "shield"
                            : item.type === "armor"
                                ? "armor"
                                : item.type === "scroll"
                                    ? "scroll"
                                    : item.type === "staff"
                                        ? "staff"
                                        : item.type === "food"
                                            ? "food"
                                            : "heal";

                if (drawSpriteAtViewCell(itemKey, vx, vy, viewWidth, viewHeight, 0.14)) {
                    mainDisplay.draw(vx, vy, " ", "#000", "#000");
                }
            }

            // 行商人
            if (shopKeeper && shopKeeper.x === mx && shopKeeper.y === my) {
                if (drawSpriteAtViewCell("shop", vx, vy, viewWidth, viewHeight, 0.08)) {
                    mainDisplay.draw(vx, vy, " ", "#000", "#000");
                }
            }

            // モンスター
            const monster = monsters?.find((m) => m.x === mx && m.y === my && m.hp > 0);
            if (monster) {
                const mKey = getMonsterSpriteKey(monster);
                if (mKey && drawSpriteAtViewCell(mKey, vx, vy, viewWidth, viewHeight, 0.08)) {
                    mainDisplay.draw(vx, vy, " ", "#000", "#000");
                }
            }

            // プレイヤー
            if (player.x === mx && player.y === my) {
                if (drawSpriteAtViewCell("player", vx, vy, viewWidth, viewHeight, 0.08)) {
                    mainDisplay.draw(vx, vy, " ", "#000", "#000");
                }
            }
        }
    }
}