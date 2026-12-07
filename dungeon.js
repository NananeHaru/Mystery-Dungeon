import * as ROT from "https://esm.sh/rot-js";
import { player, getTotalDef, syncEquipmentName, gainExp } from "./player.js";

export const MAP_WIDTH = 80;
export const MAP_HEIGHT = 25;

export let mapData = {};
export let explored = {};
export let freeCells = [];
export let stairsPos = null;
export let shopKeeper = null;
export let monsters = [];
export let items = [];
export let currentFloor = 1;
export let currentMapSize = 40;

const WEAPON_AFFIXES = [
    { id: "vampiric", name: "吸血の", desc: "攻撃で与えたダメージの15%（最低1）HPを回復" },
    { id: "swift", name: "疾風の", desc: "獲得経験値が1.25倍（切り上げ）" },
    { id: "critical", name: "会心の", desc: "25%の確率で会心の一撃（ダメージ1.5倍・切り上げ）" }
];

const SHIELD_AFFIXES = [
    { id: "counter", name: "反撃の", desc: "被弾時に受けたダメージの30%（最低1）を反撃" },
    { id: "stomach", name: "腹持ちの", desc: "満腹度の減少量が0.7倍になる" },
    { id: "regen", name: "再生の", desc: "満腹度が0でなければ毎ターンのHP自然回復量+0.5" }
];

function rollRareAffix(type, floor, bonusChance = 0) {
    const rareChance = Math.min(0.18, 0.05 + Math.max(0, floor - 1) * 0.002 + bonusChance);
    if (ROT.RNG.getUniform() >= rareChance) {
        return null;
    }

    const pool = type === "weapon" ? WEAPON_AFFIXES : SHIELD_AFFIXES;
    const idx = Math.floor(ROT.RNG.getUniform() * pool.length);
    return { ...pool[idx] };
}

export function getMapSizeForFloor(floor) {
    if (floor <= 5) return 40;
    if (floor <= 15) return 50;
    if (floor <= 30) return 60;
    if (floor <= 50) return 70;
    return 80;
}

export function goToNextFloor() {
    currentFloor++;
    return currentFloor;
}

export function resetFloorToFirst() {
    currentFloor = 1;
    currentMapSize = getMapSizeForFloor(currentFloor);
    return currentFloor;
}

export function resetDungeon() {
    mapData = {};
    explored = {};
    freeCells = [];
    stairsPos = null;
    shopKeeper = null;
    monsters = [];
    items = [];
}

export function updateExplored() {
    const sightRadius = 5;
    for (let dy = -sightRadius; dy <= sightRadius; dy++) {
        for (let dx = -sightRadius; dx <= sightRadius; dx++) {
            let tx = player.x + dx;
            let ty = player.y + dy;
            if (tx >= 0 && tx < currentMapSize && ty >= 0 && ty < currentMapSize) {
                explored[`${tx},${ty}`] = true;
            }
        }
    }
}

export function createWeaponForFloor(x, y, floor, plus = 0, affixBonusChance = 0) {
    let baseWeapon;
    if (floor >= 25) {
        baseWeapon = { baseName: "秘剣", basePower: 10, char: "/", color: "#f0f" };
    } else if (floor >= 10) {
        baseWeapon = { baseName: "鋼の剣", basePower: 7, char: "/", color: "#7df" };
    } else if (floor >= 3) {
        baseWeapon = { baseName: "鉄の剣", basePower: 4, char: "/", color: "#0ff" };
    } else {
        baseWeapon = { baseName: "こんぼう", basePower: 2, char: "/", color: "#0ff" };
    }

    const affix = rollRareAffix("weapon", floor, affixBonusChance);
    const weapon = {
        x,
        y,
        type: "weapon",
        baseName: baseWeapon.baseName,
        basePower: baseWeapon.basePower,
        plus,
        affix,
        char: baseWeapon.char,
        color: affix ? "#ffd700" : baseWeapon.color
    };
    syncEquipmentName(weapon);
    return weapon;
}

export function createShieldForFloor(x, y, floor, plus = 0, affixBonusChance = 0) {
    let baseShield;
    if (floor >= 25) {
        baseShield = { baseName: "聖盾", basePower: 8, char: "[", color: "#a8f" };
    } else if (floor >= 10) {
        baseShield = { baseName: "鋼の盾", basePower: 5, char: "[", color: "#79f" };
    } else if (floor >= 3) {
        baseShield = { baseName: "鉄の盾", basePower: 3, char: "[", color: "#58f" };
    } else {
        baseShield = { baseName: "皮の盾", basePower: 1, char: "[", color: "#58f" };
    }

    const affix = rollRareAffix("shield", floor, affixBonusChance);
    const shield = {
        x,
        y,
        type: "shield",
        baseName: baseShield.baseName,
        basePower: baseShield.basePower,
        plus,
        affix,
        char: baseShield.char,
        color: affix ? "#ffd700" : baseShield.color
    };
    syncEquipmentName(shield);
    return shield;
}

export function createRandomItem(x, y) {
    const r = ROT.RNG.getUniform();
    const floorOffset = Math.max(0, currentFloor - 1);

    const maxBonus = currentFloor >= 30 ? 3 : currentFloor >= 12 ? 2 : currentFloor >= 5 ? 1 : 0;
    const bonusRoll = ROT.RNG.getUniform();
    const bonus = maxBonus === 0
        ? 0
        : bonusRoll < 0.45
            ? 0
            : bonusRoll < 0.8
                ? 1
                : Math.min(maxBonus, 2 + (bonusRoll < 0.93 ? 0 : 1));

    if (r < 0.14) {
        const amount = Math.max(15, Math.round((25 + ROT.RNG.getUniform() * 25) * (1 + floorOffset * 0.15)));
        return {
            x,
            y,
            name: `${amount}G`,
            type: "gold",
            amount,
            char: "$",
            color: "#ffd700"
        };
    } else if (r < 0.42) {
        if (currentFloor >= 15 && ROT.RNG.getUniform() < 0.55) {
            return { x, y, name: "特効薬草", type: "heal", healAmount: 35, char: "!", color: "#5f5" };
        }
        return { x, y, name: "薬草", type: "heal", healAmount: 15, char: "!", color: "#0f0" };
    } else if (r < 0.60) {
        if (currentFloor >= 10 && ROT.RNG.getUniform() < 0.45) {
            return { x, y, name: "大きなおにぎり", type: "food", restoreAmount: 75, char: "%", color: "#fc0" };
        }
        return { x, y, name: "おにぎり", type: "food", restoreAmount: 40, char: "%", color: "#fa0" };
    } else if (r < 0.76) {
        return createWeaponForFloor(x, y, currentFloor, bonus, 0);
    } else if (r < 0.90) {
        return createShieldForFloor(x, y, currentFloor, bonus, 0);
    } else {
        const sub = ROT.RNG.getUniform();
        if (sub < 0.25) {
            return {
                x,
                y,
                name: "雷撃の杖",
                type: "staff_lightning",
                charges: 3,
                range: 6,
                damage: 20 + Math.floor(floorOffset * 0.4),
                char: "/",
                color: "#8ff"
            };
        }
        if (sub < 0.50) {
            return {
                x,
                y,
                name: "吹き飛ばしの杖",
                type: "staff_knockback",
                charges: 3,
                range: 5,
                pushDistance: 3,
                bumpDamage: 6 + Math.floor(floorOffset * 0.2),
                char: "/",
                color: "#fa0"
            };
        }
        if (currentFloor >= 12 && ROT.RNG.getUniform() < 0.45) {
            return {
                x,
                y,
                name: "爆炎の巻物",
                type: "scroll_fire",
                fireDamage: 24 + Math.floor(floorOffset * 0.4),
                fireRadius: 4,
                char: "?",
                color: "#f55"
            };
        }
        return {
            x,
            y,
            name: "火炎の巻物",
            type: "scroll_fire",
            fireDamage: 12,
            fireRadius: 3,
            char: "?",
            color: "#f90"
        };
    }
}

export function createShopStock(floor) {
    const floorScale = 1 + Math.max(0, floor - 1) * 0.12;
    const priceOf = (base) => Math.max(10, Math.round(base * floorScale));

    const healItem = floor >= 15
        ? { name: "特効薬草", type: "heal", healAmount: 35, char: "!", color: "#5f5" }
        : { name: "薬草", type: "heal", healAmount: 15, char: "!", color: "#0f0" };

    const foodItem = floor >= 10
        ? { name: "大きなおにぎり", type: "food", restoreAmount: 75, char: "%", color: "#fc0" }
        : { name: "おにぎり", type: "food", restoreAmount: 40, char: "%", color: "#fa0" };

    const weaponItem = createWeaponForFloor(0, 0, floor, 0, 0.04);
    const shieldItem = createShieldForFloor(0, 0, floor, 0, 0.04);

    const scrollItem = floor >= 12
        ? { name: "爆炎の巻物", type: "scroll_fire", fireDamage: 24 + Math.floor((floor - 1) * 0.4), fireRadius: 4, char: "?", color: "#f55" }
        : { name: "火炎の巻物", type: "scroll_fire", fireDamage: 12, fireRadius: 3, char: "?", color: "#f90" };

    const staffItem = {
        name: "雷撃の杖",
        type: "staff_lightning",
        charges: 3,
        range: 6,
        damage: 20 + Math.floor((floor - 1) * 0.4),
        char: "/",
        color: "#8ff"
    };

    return [
        { item: healItem, price: priceOf(healItem.type === "heal" && healItem.healAmount >= 35 ? 60 : 30) },
        { item: foodItem, price: priceOf(foodItem.restoreAmount >= 75 ? 65 : 35) },
        { item: weaponItem, price: priceOf(75 + weaponItem.basePower * 10 + (weaponItem.affix ? 45 : 0)) },
        { item: shieldItem, price: priceOf(70 + shieldItem.basePower * 12 + (shieldItem.affix ? 45 : 0)) },
        { item: scrollItem, price: priceOf(80) },
        { item: staffItem, price: priceOf(95) }
    ];
}

export function rollMonsterGold(monster, floor) {
    const chance = 0.45;
    if (ROT.RNG.getUniform() >= chance) return 0;
    const base = Math.max(8, (monster?.exp ?? 5) * 2);
    const floorBonus = 1 + Math.max(0, floor - 1) * 0.1;
    return Math.max(5, Math.round(base * floorBonus * (0.8 + ROT.RNG.getUniform() * 0.5)));
}

export function createMonsterForFloor(x, y) {
    const floorOffset = Math.max(0, currentFloor - 1);
    const scale = 1 + floorOffset * 0.25;

    let base;
    if (currentFloor === 1) {
        base = ROT.RNG.getUniform() < 0.2
            ? { name: "オーク", hp: 14, atk: 6, exp: 8, char: "o", color: "#fa0" }
            : { name: "ゴブリン", hp: 7, atk: 4, exp: 5, char: "g", color: "#f00" };
    } else if (currentFloor <= 3) {
        base = ROT.RNG.getUniform() < 0.55
            ? { name: "オーク", hp: 15, atk: 7, exp: 9, char: "o", color: "#fa0" }
            : { name: "ゴブリン", hp: 8, atk: 5, exp: 6, char: "g", color: "#f00" };
    } else {
        const dragonChance = currentFloor < 4
            ? 0
            : Math.min(0.80, 0.10 + (currentFloor - 4) * 0.015);
        if (ROT.RNG.getUniform() < dragonChance) {
            base = { name: "ドラゴン", hp: 30, atk: 12, exp: 20, char: "D", color: "#d0f" };
        } else {
            base = { name: "オーク", hp: 17, atk: 8, exp: 11, char: "o", color: "#fa0" };
        }
    }

    const hp = Math.max(1, Math.round(base.hp * scale + floorOffset * 1.4));
    const atk = Math.max(1, Math.round(base.atk * scale + floorOffset * 0.6));

    const expScale = 1 + floorOffset * 0.2 + Math.pow(floorOffset / 25, 1.15) * 0.6;
    const exp = Math.max(1, Math.round(base.exp * expScale));

    return {
        x,
        y,
        name: base.name,
        hp,
        atk,
        exp,
        char: base.char,
        color: base.color
    };
}

export function spawnMonster() {
    let allFloorCells = Object.keys(mapData).filter(key => mapData[key] === ".");
    let validCells = allFloorCells.filter(key => {
        let [x, y] = key.split(",").map(Number);
        let dist = Math.abs(x - player.x) + Math.abs(y - player.y);
        let hasMonster = monsters.some(m => m.x === x && m.y === y);
        let hasShop = shopKeeper && shopKeeper.x === x && shopKeeper.y === y;
        return dist >= 8 && !hasMonster && !hasShop;
    });

    if (validCells.length > 0) {
        let chosen = validCells[Math.floor(ROT.RNG.getUniform() * validCells.length)];
        let [mx, my] = chosen.split(",").map(Number);
        monsters.push(createMonsterForFloor(mx, my));
    }
}

function countOpenNeighbors4(x, y) {
    const dirs4 = [[0, -1], [0, 1], [-1, 0], [1, 0]];
    let open = 0;
    for (const [dx, dy] of dirs4) {
        if (mapData[`${x + dx},${y + dy}`] === ".") {
            open++;
        }
    }
    return open;
}

function canReachStairsWithoutBlocking(startX, startY, goalX, goalY, blockedX, blockedY) {
    const path = [];
    const astar = new ROT.Path.AStar(
        goalX,
        goalY,
        (x, y) => {
            if (x === blockedX && y === blockedY) return false;
            return mapData[`${x},${y}`] === ".";
        },
        { topology: 4 }
    );
    astar.compute(startX, startY, (x, y) => {
        path.push([x, y]);
    });
    return path.length > 0;
}

function isNearRoomEntrance(x, y, room) {
    const left = room.left;
    const right = room.right;
    const top = room.top;
    const bottom = room.bottom;

    const hasDoorTop = (() => {
        for (let rx = left; rx <= right; rx++) {
            if (mapData[`${rx},${top - 1}`] === ".") return true;
        }
        return false;
    })();
    const hasDoorBottom = (() => {
        for (let rx = left; rx <= right; rx++) {
            if (mapData[`${rx},${bottom + 1}`] === ".") return true;
        }
        return false;
    })();
    const hasDoorLeft = (() => {
        for (let ry = top; ry <= bottom; ry++) {
            if (mapData[`${left - 1},${ry}`] === ".") return true;
        }
        return false;
    })();
    const hasDoorRight = (() => {
        for (let ry = top; ry <= bottom; ry++) {
            if (mapData[`${right + 1},${ry}`] === ".") return true;
        }
        return false;
    })();

    if (hasDoorTop && y <= top + 2) return true;
    if (hasDoorBottom && y >= bottom - 2) return true;
    if (hasDoorLeft && x <= left + 2) return true;
    if (hasDoorRight && x >= right - 2) return true;

    return false;
}

function pickSafeShopPosition(rooms, startX, startY, goalX, goalY, reservedKeys) {
    const preferredCandidates = [];
    const fallbackCandidates = [];

    for (const room of rooms) {
        for (let y = room.top; y <= room.bottom; y++) {
            for (let x = room.left; x <= room.right; x++) {
                const key = `${x},${y}`;
                if (mapData[key] !== "." || reservedKeys.has(key)) continue;
                if (Math.abs(x - startX) + Math.abs(y - startY) <= 2) continue;
                if (Math.abs(x - goalX) + Math.abs(y - goalY) <= 2) continue;
                if (countOpenNeighbors4(x, y) < 3) continue;

                const isInner =
                    x > room.left &&
                    x < room.right &&
                    y > room.top &&
                    y < room.bottom;

                if (isInner && !isNearRoomEntrance(x, y, room)) {
                    preferredCandidates.push(key);
                } else if (!isNearRoomEntrance(x, y, room)) {
                    fallbackCandidates.push(key);
                }
            }
        }
    }

    const pool = preferredCandidates.length > 0
        ? preferredCandidates
        : fallbackCandidates;

    const shuffled = [...pool].sort(() => ROT.RNG.getUniform() - 0.5);

    for (const key of shuffled) {
        const [sx, sy] = key.split(",").map(Number);
        if (canReachStairsWithoutBlocking(startX, startY, goalX, goalY, sx, sy)) {
            return { x: sx, y: sy };
        }
    }
    return null;
}

function carveFloorCell(x, y, outSet) {
    if (x <= 1 || x >= currentMapSize - 2 || y <= 1 || y >= currentMapSize - 2) return;
    const key = `${x},${y}`;
    mapData[key] = ".";
    outSet.add(key);
}

function carveCorridorBetweenPoints(ax, ay, bx, by, floorSet) {
    // 部屋同士をつなぐL字通路（余計な周回ループを避けるため単純な折れ線にする）
    const horizontalFirst = ROT.RNG.getUniform() < 0.5;
    let cx = ax;
    let cy = ay;

    carveFloorCell(cx, cy, floorSet);

    if (horizontalFirst) {
        while (cx !== bx) {
            cx += cx < bx ? 1 : -1;
            carveFloorCell(cx, cy, floorSet);
        }
        while (cy !== by) {
            cy += cy < by ? 1 : -1;
            carveFloorCell(cx, cy, floorSet);
        }
    } else {
        while (cy !== by) {
            cy += cy < by ? 1 : -1;
            carveFloorCell(cx, cy, floorSet);
        }
        while (cx !== bx) {
            cx += cx < bx ? 1 : -1;
            carveFloorCell(cx, cy, floorSet);
        }
    }
}

function buildShirenStyleDungeon(size, floor) {
    // 全体を壁(#)で初期化
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            mapData[`${x},${y}`] = "#";
        }
    }

    // マップサイズに応じて区画数（グリッド）を決定
    const cols = size >= 70 ? 4 : size >= 50 ? 3 : 3;
    const rows = size >= 70 ? 4 : size >= 50 ? 3 : 3;

    const usableW = size - 4;
    const usableH = size - 4;
    const zoneW = Math.floor(usableW / cols);
    const zoneH = Math.floor(usableH / rows);

    const zones = [];
    const rooms = [];
    const floorSet = new Set();

    for (let gy = 0; gy < rows; gy++) {
        for (let gx = 0; gx < cols; gx++) {
            const zLeft = 2 + gx * zoneW;
            const zRight = gx === cols - 1 ? size - 3 : zLeft + zoneW - 1;
            const zTop = 2 + gy * zoneH;
            const zBottom = gy === rows - 1 ? size - 3 : zTop + zoneH - 1;

            const zWidth = zRight - zLeft + 1;
            const zHeight = zBottom - zTop + 1;

            // 各区画に1つ部屋を作る（壁の余白を残して部屋と通路のメリハリを出す）
            const minRoomW = 4;
            const minRoomH = 4;
            const maxRoomW = Math.max(minRoomW, Math.min(zWidth - 3, 9));
            const maxRoomH = Math.max(minRoomH, Math.min(zHeight - 3, 8));

            const roomW = minRoomW + Math.floor(ROT.RNG.getUniform() * (maxRoomW - minRoomW + 1));
            const roomH = minRoomH + Math.floor(ROT.RNG.getUniform() * (maxRoomH - minRoomH + 1));

            const maxLeft = Math.max(zLeft + 1, zRight - roomW);
            const maxTop = Math.max(zTop + 1, zBottom - roomH);

            const left = zLeft + 1 + Math.floor(ROT.RNG.getUniform() * Math.max(1, maxLeft - (zLeft + 1) + 1));
            const top = zTop + 1 + Math.floor(ROT.RNG.getUniform() * Math.max(1, maxTop - (zTop + 1) + 1));
            const right = Math.min(size - 3, left + roomW - 1);
            const bottom = Math.min(size - 3, top + roomH - 1);

            const room = {
                id: zones.length,
                gx,
                gy,
                left,
                right,
                top,
                bottom,
                centerX: Math.floor((left + right) / 2),
                centerY: Math.floor((top + bottom) / 2)
            };

            for (let ry = room.top; ry <= room.bottom; ry++) {
                for (let rx = room.left; rx <= room.right; rx++) {
                    carveFloorCell(rx, ry, floorSet);
                }
            }

            zones.push(room);
            rooms.push(room);
        }
    }

    // Union-Find で全区画を連結（最小限の通路＋少数のループでシレンらしい構成に）
    const parent = zones.map((_, idx) => idx);
    const find = (a) => {
        while (parent[a] !== a) {
            parent[a] = parent[parent[a]];
            a = parent[a];
        }
        return a;
    };
    const unite = (a, b) => {
        const ra = find(a);
        const rb = find(b);
        if (ra === rb) return false;
        parent[rb] = ra;
        return true;
    };

    const neighborEdges = [];
    for (let i = 0; i < zones.length; i++) {
        for (let j = i + 1; j < zones.length; j++) {
            const manhattan = Math.abs(zones[i].gx - zones[j].gx) + Math.abs(zones[i].gy - zones[j].gy);
            if (manhattan === 1) {
                neighborEdges.push([i, j]);
            }
        }
    }

    const shuffledEdges = [...neighborEdges].sort(() => ROT.RNG.getUniform() - 0.5);
    const extraEdges = [];

    for (const [a, b] of shuffledEdges) {
        if (unite(a, b)) {
            carveCorridorBetweenPoints(zones[a].centerX, zones[a].centerY, zones[b].centerX, zones[b].centerY, floorSet);
        } else {
            extraEdges.push([a, b]);
        }
    }

    // ぐるぐる周回通路になりすぎないよう、追加接続は15%程度に抑える
    const extraChance = floor <= 5 ? 0.12 : 0.18;
    for (const [a, b] of extraEdges) {
        if (ROT.RNG.getUniform() < extraChance) {
            carveCorridorBetweenPoints(zones[a].centerX, zones[a].centerY, zones[b].centerX, zones[b].centerY, floorSet);
        }
    }

    freeCells.push(...floorSet);
    return rooms;
}

export function generateNewFloor() {
    resetDungeon();
    currentMapSize = getMapSizeForFloor(currentFloor);

    const rooms = buildShirenStyleDungeon(currentMapSize, currentFloor);

    const roomCells = [];
    rooms.forEach(room => {
        for (let y = room.top; y <= room.bottom; y++) {
            for (let x = room.left; x <= room.right; x++) {
                const key = `${x},${y}`;
                if (mapData[key] === ".") {
                    roomCells.push(key);
                }
            }
        }
    });

    let targetCells = roomCells.length > 0 ? [...roomCells] : [...freeCells];

    let stairsIdx = Math.floor(ROT.RNG.getUniform() * targetCells.length);
    let stairsKey = targetCells.splice(stairsIdx, 1)[0];
    let sParts = stairsKey.split(",");
    stairsPos = { x: parseInt(sParts[0]), y: parseInt(sParts[1]) };

    let playerIdx = Math.floor(ROT.RNG.getUniform() * targetCells.length);
    let playerKey = targetCells.splice(playerIdx, 1)[0];
    let pParts = playerKey.split(",");
    player.x = parseInt(pParts[0]);
    player.y = parseInt(pParts[1]);

    const reservedKeys = new Set([stairsKey, playerKey]);

    const shouldSpawnShop = (currentFloor % 3 === 0) || (ROT.RNG.getUniform() < 0.25);
    if (shouldSpawnShop) {
        const shopPos = pickSafeShopPosition(
            rooms,
            player.x,
            player.y,
            stairsPos.x,
            stairsPos.y,
            reservedKeys
        );
        if (shopPos) {
            const shopKey = `${shopPos.x},${shopPos.y}`;
            reservedKeys.add(shopKey);
            const remIdx = targetCells.indexOf(shopKey);
            if (remIdx !== -1) targetCells.splice(remIdx, 1);

            shopKeeper = {
                x: shopPos.x,
                y: shopPos.y,
                name: "行商人",
                char: "S",
                color: "#ffd700",
                stock: createShopStock(currentFloor)
            };
        }
    }

    let remainingCells = targetCells.filter(k => !reservedKeys.has(k));

    for (let i = 0; i < 6; i++) {
        if (remainingCells.length === 0) break;
        let iIdx = Math.floor(ROT.RNG.getUniform() * remainingCells.length);
        let iParts = remainingCells.splice(iIdx, 1)[0].split(",");
        items.push(createRandomItem(parseInt(iParts[0]), parseInt(iParts[1])));
    }

    let monsterCount = 4 + Math.min(12, Math.floor(currentFloor * 0.6));
    for (let i = 0; i < monsterCount; i++) {
        if (remainingCells.length === 0) break;
        let mIdx = Math.floor(ROT.RNG.getUniform() * remainingCells.length);
        let mParts = remainingCells.splice(mIdx, 1)[0].split(",");
        monsters.push(createMonsterForFloor(parseInt(mParts[0]), parseInt(mParts[1])));
    }
}

export function updateMonsters(logCallback, updateUICallback, gameOverCallback) {
    const dirs8 = [
        [0, -1], [0, 1], [-1, 0], [1, 0],
        [-1, -1], [1, -1], [-1, 1], [1, 1]
    ];

    const hasClearDiagonal = (fromX, fromY, toX, toY) => {
        const dx = toX - fromX;
        const dy = toY - fromY;
        if (dx !== 0 && dy !== 0) {
            if (mapData[`${fromX + dx},${fromY}`] === "#" || mapData[`${fromX},${fromY + dy}`] === "#") {
                return false;
            }
        }
        return true;
    };

    const isPassable = (x, y, selfMonster) => {
        if (x < 0 || x >= currentMapSize || y < 0 || y >= currentMapSize) return false;
        if (mapData[`${x},${y}`] !== ".") return false;
        if (x === player.x && y === player.y) return false;
        if (shopKeeper && shopKeeper.x === x && shopKeeper.y === y) return false;
        return !monsters.some(other => other !== selfMonster && other.x === x && other.y === y);
    };

    const canStepTo = (fromX, fromY, toX, toY, selfMonster) => {
        if (!hasClearDiagonal(fromX, fromY, toX, toY)) {
            return false;
        }
        return isPassable(toX, toY, selfMonster);
    };

    const attackPlayer = (m) => {
        let damage = Math.max(1, m.atk - getTotalDef());
        player.hp -= damage;
        logCallback(`${m.name}の攻撃！ ${damage} のダメージを受けた！`);

        if (player.hp > 0 && player.shield && player.shield.affix && player.shield.affix.id === "counter") {
            const counterDmg = Math.max(1, Math.floor(damage * 0.3));
            m.hp -= counterDmg;
            if (m.hp <= 0) {
                logCallback(`→ 反撃の盾が発動！ ${m.name}に ${counterDmg} の反撃ダメージを与えて倒した！`);
                const mIndex = monsters.indexOf(m);
                if (mIndex !== -1) monsters.splice(mIndex, 1);
                gainExp(m.exp, logCallback);
            } else {
                logCallback(`→ 反撃の盾が発動！ ${m.name}に ${counterDmg} の反撃ダメージ！（残りHP: ${m.hp}）`);
            }
        }

        updateUICallback();

        if (player.hp <= 0) {
            player.hp = 0;
            player.char = "X";
            player.color = "#f00";
            updateUICallback();
            gameOverCallback();
        }
    };

    monsters.forEach(m => {
        if (player.hp <= 0 || m.hp <= 0) return;

        const distX = Math.abs(player.x - m.x);
        const distY = Math.abs(player.y - m.y);

        if (distX <= 1 && distY <= 1 && !(distX === 0 && distY === 0)) {
            if (hasClearDiagonal(m.x, m.y, player.x, player.y)) {
                attackPlayer(m);
            }
            return;
        }

        if (Math.max(distX, distY) > 12) return;

        const path = [];
        const astar = new ROT.Path.AStar(
            player.x,
            player.y,
            (x, y) => {
                if (x === player.x && y === player.y) return true;
                if (x < 0 || x >= currentMapSize || y < 0 || y >= currentMapSize) return false;
                if (mapData[`${x},${y}`] !== ".") return false;
                if (shopKeeper && shopKeeper.x === x && shopKeeper.y === y) return false;
                const occupied = monsters.some(other => other !== m && other.x === x && other.y === y);
                return !occupied;
            },
            { topology: 8 }
        );

        astar.compute(m.x, m.y, (x, y) => {
            path.push([x, y]);
        });

        let moved = false;
        if (path.length >= 2) {
            const [nextX, nextY] = path[1];
            if (nextX === player.x && nextY === player.y) {
                if (hasClearDiagonal(m.x, m.y, nextX, nextY)) {
                    attackPlayer(m);
                    moved = true;
                }
            } else if (canStepTo(m.x, m.y, nextX, nextY, m)) {
                m.x = nextX;
                m.y = nextY;
                moved = true;
            }
        }

        if (!moved) {
            let bestMove = null;
            let bestScore = Infinity;

            for (const [dx, dy] of dirs8) {
                const nx = m.x + dx;
                const ny = m.y + dy;
                if (canStepTo(m.x, m.y, nx, ny, m)) {
                    const distToPlayer = Math.hypot(player.x - nx, player.y - ny);

                    let forwardOptions = 0;
                    for (const [fdx, fdy] of dirs8) {
                        const fnx = nx + fdx;
                        const fny = ny + fdy;
                        if (canStepTo(nx, ny, fnx, fny, m)) {
                            const nextDist = Math.hypot(player.x - fnx, player.y - fny);
                            if (nextDist < distToPlayer) {
                                forwardOptions++;
                            }
                        }
                    }

                    const score = distToPlayer - forwardOptions * 0.25;
                    if (score < bestScore) {
                        bestScore = score;
                        bestMove = [nx, ny];
                    }
                }
            }

            if (bestMove) {
                [m.x, m.y] = bestMove;
            }
        }
    });
}