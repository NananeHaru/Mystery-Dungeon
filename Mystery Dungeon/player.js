export let player = {
    x: 0,
    y: 0,
    char: "@",
    color: "#ff0",
    lv: 1,
    hp: 20,
    maxHp: 20,
    atk: 3,
    def: 0,
    exp: 0,
    nextExp: 10,
    gold: 50,
    dirX: 0,
    dirY: 1,
    belly: 100,
    maxBelly: 100,
    weapon: null,
    shield: null
};

export const MAX_INVENTORY = 20;
export let inventory = [];

export function resetPlayer() {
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
}

export function gainGold(amount, logMessage) {
    const safeAmount = Math.max(1, Math.floor(amount || 0));
    player.gold += safeAmount;
    if (typeof logMessage === "function") {
        logMessage(`${safeAmount}G 手に入れた！（所持金: ${player.gold}G）`);
    }
}

// 階層に応じた強化値上限（無限階層を想定した関数）
export function getMaxPlusForFloor(floor) {
    const safeFloor = Math.max(1, floor || 1);
    return Math.floor(2 + Math.pow(safeFloor - 1, 0.7) * 1.15);
}

export function getEquipmentDisplayName(equip) {
    if (!equip) return "";
    const prefix = equip.affix ? equip.affix.name : "";
    const plus = equip.plus && equip.plus > 0 ? `+${equip.plus}` : "";
    return `${prefix}${equip.baseName}${plus}`;
}

export function syncEquipmentName(equip) {
    if (!equip) return;
    if (!equip.baseName) {
        equip.baseName = equip.name;
    }
    if (typeof equip.basePower !== "number") {
        equip.basePower = equip.power ?? 0;
    }
    if (typeof equip.plus !== "number") {
        equip.plus = 0;
    }
    equip.power = (equip.basePower ?? 0) + (equip.plus ?? 0);
    equip.name = getEquipmentDisplayName(equip);
}

export function getRegenPerTurn() {
    let baseRegen = 0.5 + Math.floor(player.lv / 10) * 0.5;
    if (player.shield && player.shield.affix && player.shield.affix.id === "regen" && player.belly > 0) {
        baseRegen += 0.5;
    }
    return baseRegen;
}

export function applyNaturalRegen() {
    if (player.belly <= 0) return 0;
    if (player.hp >= player.maxHp) return 0;

    const regen = getRegenPerTurn();
    const beforeDisplay = Math.floor(player.hp);
    player.hp = Math.min(player.maxHp, Number((player.hp + regen).toFixed(2)));
    const afterDisplay = Math.floor(player.hp);

    return Math.max(0, afterDisplay - beforeDisplay);
}

export function getTotalAtk() {
    let weaponPower = 0;
    if (player.weapon) {
        syncEquipmentName(player.weapon);
        weaponPower = player.weapon.power;
    }
    return player.atk + weaponPower;
}

export function getTotalDef() {
    let shieldPower = 0;
    if (player.shield) {
        syncEquipmentName(player.shield);
        shieldPower = player.shield.power;
    }
    return player.def + shieldPower;
}

export function gainExp(amount, logMessage) {
    let finalExp = amount;
    if (player.weapon && player.weapon.affix && player.weapon.affix.id === "swift") {
        finalExp = Math.max(1, Math.ceil(amount * 1.25));
    }

    player.exp += finalExp;
    logMessage(`経験値を ${finalExp} 獲得した！`);

    while (player.exp >= player.nextExp) {
        player.exp -= player.nextExp;
        player.lv++;

        const hpGain = 5 + Math.floor(player.lv / 5);
        const atkGain = 2 + (player.lv % 3 === 0 ? 1 : 0);
        const defGain = player.lv % 2 === 0 ? 1 : 0;

        player.maxHp += hpGain;
        player.hp = Math.min(player.maxHp, player.hp + hpGain);
        player.atk += atkGain;
        player.def += defGain;
        player.nextExp = Math.floor(player.nextExp * 1.45);

        logMessage(`== レベルが ${player.lv} に上がった！（最大HP+${hpGain} / 攻撃+${atkGain} / 防御+${defGain}） ==`);
    }
}

export function decreaseBelly(amount, logMessage, gameOverCallback) {
    let actualDecrease = amount;
    if (player.shield && player.shield.affix && player.shield.affix.id === "stomach") {
        actualDecrease = amount * 0.7;
    }

    if (player.belly > 0) {
        player.belly = Math.max(0, player.belly - actualDecrease);
        if (player.belly === 0) {
            logMessage("お腹が空いて力が抜ける…！");
        }
    } else {
        player.hp -= 1;
        logMessage("空腹でHPが 1 減った！");
        if (player.hp <= 0) {
            player.hp = 0;
            player.char = "X";
            player.color = "#f00";
            gameOverCallback();
        }
    }
}

export function restoreBelly(amount) {
    const before = Math.floor(player.belly);
    player.belly = Math.min(player.maxBelly, player.belly + amount);
    if (player.belly === player.maxBelly) {
        player.belly = player.maxBelly;
    }
    const after = Math.floor(player.belly);
    return Math.max(0, after - before);
}