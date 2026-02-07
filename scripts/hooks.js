(() => {
  const CONSTANTS = Object.freeze({
    /** The name of the module. */
    MODULE_NAME: "lob-counts_manor-pk-v13",

    /** Journal Entry to open after module is first activated / updated. */
    JOURNAL_ID: "Compendium.lob-counts_manor-pk-v13.journals-sa.JournalEntry.zCKCljcE8olXTyGS",

    /** Pack name as defined in module.json (dnd5e adventure) */
    DND5E_COMPENDIUM: "adventure-5e",

    /** Pack name as defined in module.json (system agnostic adventure) */
    SYSTEM_AGNOSTIC_COMPENDIUM: "adventure-sa",

    /** World setting keys */
    SETTING_IMPORTED_VERSION: "imported",
    SETTING_PROMPTED: "prompted",

    /** Sheet namespace (must match sheetClass strings) */
    SHEET_NAMESPACE: "pyram-king-adventures",

    /** Sheet class strings (flags.core.sheetClass) */
    SHEET_CLASS_5E: "pyram-king-adventures.PK5eJournalSheet",
    SHEET_CLASS_SA: "pyram-king-adventures.PKJournalSheet",
  });

  /* -------------------------------------------- */
  /* Helpers                                      */
  /* -------------------------------------------- */

  const isOurAdventurePack = (packId) => {
    return [
      `${CONSTANTS.MODULE_NAME}.${CONSTANTS.DND5E_COMPENDIUM}`,
      `${CONSTANTS.MODULE_NAME}.${CONSTANTS.SYSTEM_AGNOSTIC_COMPENDIUM}`,
    ].includes(packId);
  };

  const enforceJournalSheetClass = async (journals, sheetClass) => {
    if (!journals?.length) return;

    const updates = [];
    for (const j of journals) {
      const current = foundry.utils.getProperty(j, "flags.core.sheetClass");
      if (current !== sheetClass) {
        updates.push({ _id: j.id, "flags.core.sheetClass": sheetClass });
      }
    }

    if (updates.length) {
      await JournalEntry.updateDocuments(updates);
    }
  };

  /* -------------------------------------------- */
  /* Hooks                                        */
  /* -------------------------------------------- */

  /**
   * After an Adventure is imported: regenerate thumbnails for created/updated scenes.
   */
  async function handleAdventureImport(adventure, formData, created, updated) {
    if (!isOurAdventurePack(adventure.pack)) return;

    const sceneUpdates = [];

    for (const scene of created?.Scene || []) {
      const thumb = await scene.createThumbnail();
      sceneUpdates.push({ _id: scene.id, thumb: thumb.thumb });
    }

    for (const scene of updated?.Scene || []) {
      const thumb = await scene.createThumbnail();
      sceneUpdates.push({ _id: scene.id, thumb: thumb.thumb });
    }

    if (sceneUpdates.length) {
      await Scene.updateDocuments(sceneUpdates);
    }
  }

  Hooks.on("importAdventure", handleAdventureImport);

  /**
   * When opening compendium: if user opened SA pack on dnd5e system, prompt to switch.
   */
  async function handleCompendiumRender(compendium, html, data) {
    const metadata = compendium?.options?.collection?.metadata ?? compendium?.metadata;
    if (!isOurAdventurePack(metadata?.id)) return;

    // If pack is system-agnostic (no system field) but world is dnd5e, prompt to switch.
    if (!metadata.system && game.system.id === "dnd5e") {
      Dialog.prompt({
        title: "Incorrect System",
        content:
          `<p>You have opened the <em>System Agnostic</em> version of this module.</p>` +
          `<hr><p>Would you like open the <em>dnd5e version</em> instead?</p>`,
        label: 'Switch to "dnd5e" version',
        callback: () => {
          compendium.close();
          game.packs
            .get(`${CONSTANTS.MODULE_NAME}.${CONSTANTS.DND5E_COMPENDIUM}`)
            .render(true);
        },
      });
    }
  }

  Hooks.on("renderCompendium", handleCompendiumRender);

  /**
   * Pre-import cleanup for SA adventure: strip heavy token delta fields.
   */
  Hooks.on("preImportAdventure", (adventure, formData, toCreate, toUpdate) => {
    if (adventure?.pack !== `${CONSTANTS.MODULE_NAME}.${CONSTANTS.SYSTEM_AGNOSTIC_COMPENDIUM}`) {
      return true;
    }

    const cleanTokens = (scenes) => {
      scenes?.forEach((scene) => {
        scene.tokens?.forEach((token) => {
          ["effects", "flags", "items", "ownership", "system"].forEach((prop) => {
            delete token.delta?.[prop];
          });
        });
      });
    };

    cleanTokens(toCreate.Scene);
    cleanTokens(toUpdate.Scene);

    return true;
  });

  /**
   * After import: enforce correct journal sheetClass on imported journals
   * - dnd5e pack -> PK5eJournalSheet
   * - SA pack    -> PKJournalSheet
   *
   * This ensures first-time users get the Legends sheet consistently.
   */
  Hooks.on("importAdventure", async (adventure, formData, created, updated) => {
    if (!adventure?.pack?.startsWith(CONSTANTS.MODULE_NAME)) return;

    const journals = (created?.JournalEntry ?? []).concat(updated?.JournalEntry ?? []);
    if (!journals.length) return;

    // If importing the dnd5e version into a dnd5e world, set 5e sheet
    if (adventure.pack === `${CONSTANTS.MODULE_NAME}.${CONSTANTS.DND5E_COMPENDIUM}`) {
      if (game.system.id === "dnd5e") {
        await enforceJournalSheetClass(journals, CONSTANTS.SHEET_CLASS_5E);
      }
      return;
    }

    // Otherwise (system-agnostic import), set SA sheet
    await enforceJournalSheetClass(journals, CONSTANTS.SHEET_CLASS_SA);
  });

  /**
   * Init: register the Legends journal sheet and make it default.
   */
  Hooks.on("init", () => {
    if (game.system.id === "dnd5e") {
      import("./journal-sheet-5e.mjs").then(({ PK5eJournalSheet }) => {
        DocumentSheetConfig.registerSheet(
          JournalEntry,
          CONSTANTS.SHEET_NAMESPACE,
          PK5eJournalSheet,
          {
            types: ["base"],
            label: "Legends of Sheet",
            makeDefault: true, // <-- THIS makes it auto-load
          }
        );
      });
    } else {
      import("./journal-sheet.mjs").then(({ PKJournalSheet }) => {
        DocumentSheetConfig.registerSheet(
          JournalEntry,
          CONSTANTS.SHEET_NAMESPACE,
          PKJournalSheet,
          {
            types: ["base"],
            label: "Legends of Sheet",
            makeDefault: true, // <-- THIS makes it auto-load
          }
        );
      });
    }
  });

  /**
   * Ready: register settings, run module init prompt, validate dnd5e version.
   */
  Hooks.on("ready", async () => {
    game.settings.register(CONSTANTS.MODULE_NAME, CONSTANTS.SETTING_IMPORTED_VERSION, {
      scope: "world",
      config: false,
      type: String,
      default: "0.0.0",
    });

    game.settings.register(CONSTANTS.MODULE_NAME, CONSTANTS.SETTING_PROMPTED, {
      scope: "world",
      config: false,
      type: String,
      default: "0.0.0",
    });

    await initialiseModule();

    if (game.system.id === "dnd5e" && foundry.utils.isNewerVersion("4.2", game.system.version)) {
      ui.notifications.error(
        `Legends of Barovia requires D&D 4.2 or greater. You are running ${game.system.version}. Actors and items will be missing their attack and damage details.`,
        { permanent: true }
      );
    }
  });

  /* -------------------------------------------- */
  /* Module Init Prompt                           */
  /* -------------------------------------------- */

  const initialiseModule = async () => {
    const promptedVersion =
      game.settings.get(CONSTANTS.MODULE_NAME, CONSTANTS.SETTING_PROMPTED) || "0.0.0";

    const module = game.modules.get(CONSTANTS.MODULE_NAME);
    const moduleVersion = module?.version || "0.0.0";

    if (!foundry.utils.isNewerVersion(moduleVersion, promptedVersion)) return;

    const adventurePack =
      game.system.id === "dnd5e" ? CONSTANTS.DND5E_COMPENDIUM : CONSTANTS.SYSTEM_AGNOSTIC_COMPENDIUM;

    const pack = game.packs.get(`${CONSTANTS.MODULE_NAME}.${adventurePack}`);
    if (!pack) return;

    if (!game.user.isGM) return;

    // Open importer compendium
    pack.render(true);
    await game.settings.set(CONSTANTS.MODULE_NAME, CONSTANTS.SETTING_PROMPTED, moduleVersion);

    // Open the intro journal (if configured)
    if (CONSTANTS.JOURNAL_ID) {
      fromUuid(CONSTANTS.JOURNAL_ID).then((journal) => {
        journal?.sheet?.render(true, { mode: JournalSheet.VIEW_MODES.MULTIPLE });
      });
    }
  };
})();

