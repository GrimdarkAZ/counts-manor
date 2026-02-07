/**
 * Custom journal sheet adding CSS class.
 */
export class PKJournalSheet extends JournalSheet {
  constructor(doc, options) {
    super(doc, options);
    this.options.classes.push("pkl");
  }
}
