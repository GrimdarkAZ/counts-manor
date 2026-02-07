/**
 * Custom journal sheet adding CSS class.
 */
export class PK5eJournalSheet extends dnd5e.applications.journal.JournalSheet5e {
  constructor(doc, options) {
    super(doc, options);
    this.options.classes.push("pkl");
  }
}
