const sleep = (ms = 2000) => new Promise((resolve) => setTimeout(resolve, ms));

class Commonsense {
  /**
   * @param {import('mineflayer').Bot} bot
   */
  constructor(bot) {
    this.bot = bot;
    this.isDoingTask = false;
  }

  start() {
    this.escapeCobweb().catch((err) => {
      console.error(`[${this.bot.username}] CommonSense error:`, err?.message || err);
    });
  }

  getFeetBlocks() {
    const botPos = this.bot.entity?.position;
    if (!botPos) return [];

    const corners = [
      botPos.offset(-0.3, 0, -0.3),
      botPos.offset(-0.3, 0, 0.3),
      botPos.offset(0.3, 0, -0.3),
      botPos.offset(0.3, 0, 0.3),
    ];

    return corners.map((pos) => this.bot.blockAt(pos));
  }

  async reequipWeapon() {
    if (this.bot.isUsingHeldItem) return;
    const heldName = this.bot.heldItem?.name;
    if (heldName && (heldName.includes('sword') || heldName.includes('axe'))) return;

    const weapon = this.bot.inventory
      .items()
      .find((item) => item.name.includes('sword') || item.name.includes('axe'));

    if (weapon) {
      await this.bot.equip(weapon, 'hand');
    }
  }

  async escapeCobweb() {
    if (this.isDoingTask || this.bot.isEating) return;

    let blocksAtBotPos = this.getFeetBlocks();
    let cobwebIdx = blocksAtBotPos.findIndex((b) => b?.name?.includes('cobweb'));
    if (cobwebIdx === -1) return;

    this.isDoingTask = true;
    try {
      while (cobwebIdx !== -1) {
        if (this.bot.isEating) break;

        const blockAtBotPos = blocksAtBotPos[cobwebIdx];
        if (!blockAtBotPos) break;

        const items = this.bot.inventory.items();
        const sword = items.find((item) => item.name.includes('sword'));
        const waterBucket = items.find((item) => item.name.includes('water_bucket'));
        const chorusFruit = items.find((item) => item.name.includes('chorus_fruit'));

        if (waterBucket) {
          await this.bot.lookAt(blockAtBotPos.position.offset(0.5, 0.5, 0.5), true);
          await this.bot.equip(waterBucket, 'hand');
          this.bot.activateItem(false);
          await sleep(400);

          const waterSourceBlock = this.bot.findBlock({
            matching: (block) => block.name === 'water',
            maxDistance: 3,
          });

          if (waterSourceBlock) {
            const emptyBucket = this.bot.inventory.items().find((item) => item.name === 'bucket');
            if (emptyBucket) {
              await this.bot.equip(emptyBucket, 'hand');
            }
            await this.bot.lookAt(waterSourceBlock.position.offset(0.5, 0.5, 0.5), true);
            this.bot.activateItem(false);
          }
        } else if (chorusFruit) {
          await this.bot.equip(chorusFruit, 'hand');
          this.bot.activateItem(false);
          await sleep(1600);
          this.bot.deactivateItem();
        } else if (sword) {
          if (this.bot.heldItem !== sword) {
            await this.bot.equip(sword, 'hand');
          }
          await this.bot.lookAt(blockAtBotPos.position.offset(0.5, 0.5, 0.5), true);
          await this.bot.dig(blockAtBotPos);
          await sleep(200);
        } else {
          break;
        }

        await this.bot.waitForTicks(1);
        blocksAtBotPos = this.getFeetBlocks();
        cobwebIdx = blocksAtBotPos.findIndex((b) => b?.name?.includes('cobweb'));
      }

      await this.reequipWeapon();
    } finally {
      this.isDoingTask = false;
    }
  }
}

function commonLoader(bot) {
  bot.commonsense = new Commonsense(bot);
}

module.exports = commonLoader;
