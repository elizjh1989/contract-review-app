// Sample data. Replace this with the Foundry agent's JSON in the next step.
// The quoted clauses match the lab's sample NDA (Aurelios System NDA.pdf), so
// highlighting works on that file. Other contracts will not match them.
(function () {
  const term = (id, name, value, pages, clause, justification) =>
    ({ id, name, value, pages, clause, justification });

  const categories = [
    { name: "Term & Renewal", terms: [
      term("effective", "Effective Date", "12 February 2024", [1], "Effective Date: 12 February 2024", "The date is stated at the top of the agreement."),
      term("term", "Initial Term", "Until terminated", [6], "This Agreement commences on the Effective Date and continues until terminated by either Party", "No fixed end date is given."),
      term("renewal", "Automatic Renewal", "No renewal clause", [], "", "No renewal wording was found."),
    ] },
    { name: "Termination", terms: [
      term("notice", "Termination Notice", "30 days, written", [6], "terminated by either Party upon thirty (30) days’ written notice", "Either party may end the agreement on the same notice."),
      term("survival", "Survival", "Obligations survive termination", [6], "Termination does not relieve either Party of obligations regarding Confidential Information disclosed prior to termination.", "Earlier disclosures stay protected."),
    ] },
    { name: "Payment", terms: [
      term("payment", "Payment Terms", "Not in this contract", [], "", "The sample NDA has no fees or payments."),
    ] },
    { name: "Liability & Risk", terms: [
      term("liability", "Limitation of Liability", "Not in this contract", [], "", "No liability cap or exclusion was found."),
      term("remedies", "Remedies", "Injunctive relief available", [5], "The Disclosing Party may seek injunctive relief, specific performance, or other equitable remedies", "Equitable relief is in addition to legal remedies."),
      term("confperiod", "Confidentiality Period", "5 years per disclosure", [3], "Confidentiality obligations survive for five (5) years from the date of each disclosure.", "The period runs separately for each disclosure."),
    ] },
    { name: "General Provisions", terms: [
      term("parties", "Parties", "Aurelios Systems Inc.; Maridian Analytics LLP", [1], "Aurelios Systems Inc., a corporation organized under the laws of Delaware", "Both are named as parties on page 1."),
      term("law", "Governing Law", "Delaware", [6], "This Agreement shall be governed by and construed in accordance with the laws of the State of Delaware", "Choice-of-law clause."),
      term("assign", "Assignment", "Consent required, with exceptions", [6], "Neither Party may assign or transfer this Agreement without the prior written consent of the other Party", "Affiliates and successors are excepted."),
    ] },
  ];

  const clause = (name, wording) => ({ name, wording });
  const playbooks = {
    "Standard NDA Playbook": { type: "NDA", clauses: [
      clause("Confidentiality Period", "Confidentiality lasts at least five years. Trade secrets stay protected for as long as they remain trade secrets."),
      clause("Permitted Disclosures", "Disclosure outside staff and advisers needs the other party's prior written consent."),
      clause("Data Protection", "Where personal data is shared, both parties comply with applicable data protection law."),
      clause("Termination", "Either party may end the agreement on 30 days' written notice."),
    ] },
    "Standard MSA Playbook": { type: "MSA", clauses: [
      clause("Limitation of Liability", "Each party's liability is capped at the fees paid in the previous 12 months."),
      clause("Payment Terms", "Invoices are payable within 45 days."),
      clause("Data Protection", "Contracts involving customer data include data protection and processing terms."),
      clause("Renewal", "Automatic renewal requires notice 60 days before the renewal date."),
      clause("Termination", "Either party may end the agreement on 30 days' written notice."),
    ] },
  };

  const risk = (title, status, topic, explanation, page, quote, reasoning, consequences, solution) => ({
    title, status, topic, explanation, page, reasoning,
    citations: [{ page, text: quote }], consequences, solution,
  });
  const risks = [
    risk("No longer protection for trade secrets", "risk", "Confidentiality",
      "All obligations end five years after each disclosure, including for trade secrets.", 3,
      "Confidentiality obligations survive for five (5) years from the date of each disclosure.",
      "The period applies to all information with no carve-out.",
      "Source code or algorithms could be used freely after five years.",
      "Protect trade secrets for as long as they remain trade secrets."),
    risk("Disclosure to investors without consent", "risk", "Permitted Disclosures",
      "Information may go to potential investors and acquirers without notice to the other party.", 3,
      "to its potential investors, financing partners, or acquirers under confidentiality",
      "Recipients must be bound by confidentiality, but no consent is needed.",
      "A competitor considering an acquisition could receive your information.",
      "Require prior written consent."),
    risk("Archival copies may be kept", "risk", "Return or Deletion",
      "The receiving party can keep copies for compliance or disputes.", 4,
      "Receiving Party may retain archival copies solely for regulatory compliance",
      "No end date is stated for keeping these copies.",
      "Copies may outlast the confidentiality period.",
      "State that retained copies remain confidential for as long as they are kept."),
    risk("Mutual confidentiality", "favourable", "Confidentiality",
      "Both parties carry the same confidentiality duties.", 1,
      "This Agreement imposes mutual confidentiality obligations.",
      "The duties are not one-sided.", "Each side has equal protection.", "No change needed."),
    risk("No non-compete or exclusivity", "favourable", "Restrictions",
      "The agreement does not restrict competition, exclusivity or solicitation.", 6,
      "This Agreement does not impose non-competition, exclusivity, or non-solicitation",
      "These are excluded expressly.", "You stay free to work with others.", "No change needed."),
  ];

  window.ANALYSIS_DATA = { categories, playbooks, risks };

  // The only function the review screen calls. The Foundry step swaps its body.
  window.getAnalysis = function (selectedTerms, playbook) {
    const chosen = new Set(selectedTerms);
    return {
      playbook,
      terms: categories.flatMap((c) => c.terms).filter((t) => chosen.has(t.id)).map((t) => ({ ...t })),
      risks: risks.map((r) => ({ ...r })),
    };
  };
})();
