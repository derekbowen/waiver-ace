// Starter agreements offered in the template picker, grouped by category.
// Each one is a starting point the operator edits before saving; nothing here is legal advice.

export type AgreementKind = "agreement" | "notice" | "form";

export interface AgreementCategory {
  id: string;
  label: string;
}

export interface AgreementTemplate {
  id: string;
  category: string;
  name: string;
  description: string;
  /** What the person signing is called in this document. */
  role: string;
  kind: AgreementKind;
  termsHeading: string;
  termsLabel: string;
  termsPlaceholder: string;
  intro: string;
  sections: [heading: string, text: string][];
  /** True when the signer may be signing for a child. */
  minors?: boolean;
}

export const AGREEMENT_TERMS_VARIABLE = "agreement_terms";

export const AGREEMENT_CATEGORIES: AgreementCategory[] = [
  { id: "business", label: "Business" },
  { id: "employment", label: "Employment" },
  { id: "rentals", label: "Rentals" },
  { id: "liability", label: "Liability" },
  { id: "financial", label: "Financial" },
  { id: "operations", label: "Operations" },
  { id: "sales", label: "Sales" },
  { id: "legal", label: "Legal" },
  { id: "real_estate", label: "Real estate" },
  { id: "events", label: "Events" },
];

type Def = Omit<AgreementTemplate, "category" | "kind"> & { kind?: AgreementKind };
const group = (category: string, defs: Def[]): AgreementTemplate[] =>
  defs.map((d) => ({ kind: "agreement" as const, ...d, category }));

export const AGREEMENT_TEMPLATES: AgreementTemplate[] = [
  ...group("business", [
    {
      id: "lib_nda", name: "Non-Disclosure Agreement (NDA)", role: "Other party",
      description: "Mutual promise to keep shared business information private",
      termsHeading: "PURPOSE AND TERM", termsLabel: "Why information is being shared, and for how long it must stay private",
      termsPlaceholder: "e.g. To discuss a possible partnership. Confidentiality lasts 3 years from the date signed.",
      intro: "The Business and the Other party expect to share non-public information with each other and agree to protect it as follows.",
      sections: [
        ["CONFIDENTIAL INFORMATION", "Confidential information means non-public business, financial, customer, pricing, technical and operational information that either party shares, in any form, that is marked confidential or that a reasonable person would understand to be confidential."],
        ["OBLIGATIONS", "Each party will use the other's confidential information only for the purpose stated above, protect it with at least reasonable care, and share it only with employees and advisers who need it and are bound by similar duties."],
        ["EXCLUSIONS", "These duties do not cover information that is or becomes public through no fault of the receiving party, was already lawfully known to it, is independently developed without use of the confidential information, or is lawfully received from someone else without restriction."],
        ["REQUIRED DISCLOSURE", "A party may disclose confidential information when required by law or court order, after giving the other party prompt notice where the law allows."],
        ["RETURN OF INFORMATION", "On request, each party will return or destroy the other's confidential information, except copies it must keep by law."],
        ["NO OTHER RIGHTS", "Nothing here transfers ownership of, or grants a license to, any confidential information, and neither party is required to enter into any further deal."],
      ],
    },
    {
      id: "lib_service_agreement", name: "Service Agreement", role: "Client",
      description: "Scope of work, price, schedule and responsibilities for a service",
      termsHeading: "SERVICES AND PRICE", termsLabel: "Services, price, schedule and payment terms",
      termsPlaceholder: "e.g. Weekly pool cleaning at 12 Oak St. $180 per month, billed on the 1st, due within 10 days.",
      intro: "The Business will provide the services described below to the Client on these terms.",
      sections: [
        ["PERFORMANCE", "The Business will perform the services with reasonable skill and care and in line with applicable law. The Client will provide the access, information and decisions reasonably needed to do the work."],
        ["PAYMENT", "The Client will pay the price and on the schedule stated above. Work outside the stated services needs both parties' written approval before it starts."],
        ["CHANGES AND CANCELLATION", "Either party may end this agreement by written notice. The Client pays for services performed and non-refundable costs incurred up to the end date."],
        ["LIMITS", "Neither party is liable for indirect or consequential losses, to the extent the law allows this limit. Nothing here limits liability that cannot legally be limited."],
        ["INDEPENDENT BUSINESS", "The Business acts as an independent provider, not as the Client's employee, partner or agent."],
      ],
    },
    {
      id: "lib_partnership_agreement", name: "Partnership Agreement", role: "Partner",
      description: "Contributions, profit sharing, decisions and exit terms between partners",
      termsHeading: "PARTNERSHIP DETAILS", termsLabel: "Partnership name, purpose, contributions and profit split",
      termsPlaceholder: "e.g. Lakeside Rentals. Each partner contributes $10,000 and shares profits and losses 50/50.",
      intro: "The Business and the Partner agree to carry on a business together on the terms below.",
      sections: [
        ["CONTRIBUTIONS", "Each partner will make the contributions stated above. Further contributions require the written agreement of all partners."],
        ["PROFITS AND LOSSES", "Profits and losses are shared in the proportions stated above and distributed at times the partners agree."],
        ["MANAGEMENT", "Ordinary decisions may be made by any partner acting in good faith. Borrowing, selling major assets, admitting a new partner or changing the business require all partners' agreement."],
        ["RECORDS", "Accurate books will be kept and every partner may inspect them on reasonable request."],
        ["WITHDRAWAL AND ENDING", "A partner may withdraw on written notice. On withdrawal or ending, debts are paid first and the remainder is divided according to each partner's share."],
        ["DISPUTES", "The partners will first try to resolve any dispute through good-faith discussion before taking other steps."],
      ],
    },
    {
      id: "lib_contractor_agreement", name: "Independent Contractor Agreement", role: "Contractor",
      description: "Work, pay and independent status for a contractor you hire",
      termsHeading: "WORK AND PAY", termsLabel: "Work to be done, rate or fee, and deadlines",
      termsPlaceholder: "e.g. Deliver and set up inflatables on weekends. $25 per hour, invoiced every two weeks.",
      intro: "The Business engages the Contractor to perform the work described below as an independent contractor.",
      sections: [
        ["INDEPENDENT STATUS", "The Contractor controls how and when the work is done, supplies their own tools unless stated otherwise, and is not an employee. The Contractor is responsible for their own taxes, insurance and licences. How a worker is classified depends on law, not only on this document."],
        ["PAYMENT", "The Business will pay the rate or fee stated above after receiving the Contractor's invoice. No benefits or overtime are provided."],
        ["QUALITY AND SAFETY", "The Contractor will do the work competently, safely and in line with applicable law, and will fix defective work at no extra charge."],
        ["CONFIDENTIALITY", "The Contractor will keep the Business's non-public information private and use it only for this work."],
        ["WORK PRODUCT", "Once paid for, materials created specifically for the Business under this agreement belong to the Business."],
        ["ENDING", "Either party may end this agreement by written notice. The Business pays for accepted work completed before the end date."],
      ],
    },
    {
      id: "lib_subcontractor_agreement", name: "Subcontractor Agreement", role: "Subcontractor",
      description: "Part of a larger job handed to a subcontractor",
      termsHeading: "PROJECT AND SUBCONTRACT WORK", termsLabel: "Project, the subcontracted part, price and schedule",
      termsPlaceholder: "e.g. Smith residence deck. Subcontractor installs railings for $2,400, complete by June 15.",
      intro: "The Business is the contractor on the project described below and engages the Subcontractor to perform part of it.",
      sections: [
        ["SCOPE", "The Subcontractor will supply the labour, materials and equipment needed for the subcontract work stated above and follow the project requirements the Business provides."],
        ["PAYMENT", "The Business will pay the stated price after the work is completed and accepted, or on the stated schedule."],
        ["INSURANCE AND LICENCES", "The Subcontractor will hold the licences and insurance required for the work and give proof on request."],
        ["SAFETY AND COMPLIANCE", "The Subcontractor is responsible for the safety of its own workers and for following applicable law and site rules."],
        ["CHANGES", "Changes to the work or price must be agreed in writing before the changed work begins."],
        ["RESPONSIBILITY", "The Subcontractor is responsible for loss or damage caused by its own negligence or defective work, and will correct defects promptly."],
      ],
    },
  ]),
  ...group("employment", [
    {
      id: "lib_job_application", name: "Job Application", role: "Applicant", kind: "form",
      description: "Applicant's certification and permission to check their details",
      termsHeading: "POSITION", termsLabel: "Position applied for and what the applicant must provide",
      termsPlaceholder: "e.g. Seasonal delivery driver. Applicant provides a resume, work history and two references.",
      intro: "The Applicant is applying to the Business for the position below.",
      sections: [
        ["ACCURACY", "I confirm that the resume, work history and other information I give the Business for this application are true and complete. I understand that false or missing information may lead to my application being rejected or to later dismissal."],
        ["VERIFICATION", "I allow the Business to contact the references and past employers I name to confirm the information I provide. Any background or credit check requires a separate notice and consent as the law requires."],
        ["NO PROMISE OF EMPLOYMENT", "Submitting this application does not create an offer or a contract of employment."],
        ["EQUAL OPPORTUNITY", "The Business considers applicants without regard to characteristics protected by law."],
      ],
    },
    {
      id: "lib_employment_contract", name: "Employment Contract", role: "Employee",
      description: "Role, pay, hours and conditions of employment",
      termsHeading: "POSITION AND PAY", termsLabel: "Job title, start date, pay, hours and benefits",
      termsPlaceholder: "e.g. Operations Assistant from March 1. $20 per hour, about 30 hours a week, paid every two weeks.",
      intro: "The Business employs the Employee on the terms below.",
      sections: [
        ["DUTIES", "The Employee will perform the duties of the position stated above and other reasonable duties assigned, and will follow the Business's lawful policies."],
        ["PAY AND HOURS", "The Employee is paid as stated above, less lawful deductions. Overtime, breaks and leave are provided as the law requires."],
        ["CONFIDENTIALITY", "The Employee will keep the Business's non-public information private during and after employment. This does not limit rights the law protects, including reporting to government agencies."],
        ["PROPERTY", "Business property and records must be returned when employment ends."],
        ["ENDING EMPLOYMENT", "Unless stated otherwise above or required by law, either party may end the employment at any time, with or without notice."],
      ],
    },
    {
      id: "lib_offer_letter", name: "Offer Letter", role: "Candidate",
      description: "Job offer for a candidate to accept by signing",
      termsHeading: "OFFER", termsLabel: "Job title, start date, pay and any conditions",
      termsPlaceholder: "e.g. Front Desk Associate starting April 7 at $18 per hour. Offer open until March 28.",
      intro: "The Business is pleased to offer the Candidate the position below.",
      sections: [
        ["CONDITIONS", "This offer depends on the conditions stated above and on proof of the Candidate's right to work, as the law requires."],
        ["NATURE OF EMPLOYMENT", "Unless stated otherwise above or required by law, employment is at will: either party may end it at any time. This letter is not a promise of employment for a fixed period."],
        ["ACCEPTANCE", "By signing, the Candidate accepts this offer on these terms. If it is not signed by the date stated above, the offer lapses."],
      ],
    },
    {
      id: "lib_termination_letter", name: "Termination Letter", role: "Employee", kind: "notice",
      description: "Written notice that employment is ending, with final-pay details",
      termsHeading: "TERMINATION DETAILS", termsLabel: "Last day of work, final pay and benefits information",
      termsPlaceholder: "e.g. Last day June 30. Final pay including unused vacation will be paid on the next regular payday.",
      intro: "This letter confirms that the Employee's employment with the Business is ending as set out below.",
      sections: [
        ["FINAL PAY", "The Business will pay all wages and other amounts owed through the last day, on the timeline the law requires."],
        ["RETURN OF PROPERTY", "Please return keys, equipment, uniforms, documents and other Business property by the last day."],
        ["CONTINUING DUTIES", "Confidentiality and any other lawful duties that continue after employment remain in effect."],
        ["QUESTIONS", "Questions about final pay, benefits or records can be sent to the Business at the address above."],
      ],
    },
    {
      id: "lib_handbook_acknowledgment", name: "Handbook Acknowledgment", role: "Employee", kind: "form",
      description: "Employee confirms receiving and reading the handbook",
      termsHeading: "HANDBOOK", termsLabel: "Handbook title and version or date",
      termsPlaceholder: "e.g. Employee Handbook, January 2027 edition.",
      intro: "The Employee acknowledges the handbook identified below.",
      sections: [
        ["RECEIPT", "I received a copy of, or access to, the handbook identified above and I am responsible for reading and following it."],
        ["QUESTIONS", "I had the chance to ask questions and know I can ask the Business about anything I do not understand."],
        ["NOT A CONTRACT", "I understand the handbook describes policies, is not a contract of employment, and may be updated by the Business with notice."],
      ],
    },
  ]),
  ...group("rentals", [
    {
      id: "lib_equipment_rental", name: "Equipment Rental Agreement", role: "Renter",
      description: "Rental period, fees, care and return of equipment",
      termsHeading: "EQUIPMENT AND RENTAL TERMS", termsLabel: "Equipment, rental period, fee and deposit",
      termsPlaceholder: "e.g. One pressure washer, daily rental at $75 with a $100 refundable deposit. Return by 6 pm.",
      intro: "The Business rents the equipment described below to the Renter on these terms.",
      sections: [
        ["CONDITION", "The Renter has inspected the equipment or will inspect it at pickup, and must report any problem before using it."],
        ["USE", "The Renter will use the equipment safely, only for its intended purpose, follow instructions given, and not lend or sublet it."],
        ["RETURN AND LATE FEES", "The equipment must be returned on time in the same condition, apart from normal wear. Late returns are charged at the stated rate for the extra time."],
        ["LOSS OR DAMAGE", "The Renter is responsible for loss, theft or damage while the equipment is in their care, up to the cost of repair or replacement."],
        ["DEPOSIT", "Any deposit is returned after the equipment is checked in, less amounts owed under this agreement."],
        ["RISK", "The Renter understands that using equipment involves risk of injury and accepts responsibility for their own use of it, to the extent the law allows."],
      ],
    },
    {
      id: "lib_vehicle_rental", name: "Vehicle Rental Agreement", role: "Renter",
      description: "Vehicle, drivers, fuel, mileage and damage responsibility",
      termsHeading: "VEHICLE AND RENTAL TERMS", termsLabel: "Vehicle, rental period, rate, mileage and deposit",
      termsPlaceholder: "e.g. 2024 Ford Transit, plate ABC-123. $95 per day, 150 miles per day included, $300 deposit.",
      intro: "The Business rents the vehicle described below to the Renter on these terms.",
      sections: [
        ["DRIVERS", "Only the Renter and drivers the Business has approved may drive. Every driver must hold a valid licence and meet the Business's age requirement. Staff check licences in person; a signature is not identity verification."],
        ["USE", "The vehicle may not be used while impaired, for illegal purposes, for racing or towing unless approved, or outside the agreed area."],
        ["FUEL AND RETURN", "Return the vehicle on time, at the agreed location, with the same fuel or charge level and in the same condition apart from normal wear."],
        ["INSURANCE", "The Renter must hold insurance that covers this rental unless the Business states in writing that it provides cover. This agreement does not create insurance coverage."],
        ["DAMAGE, TICKETS AND TOLLS", "The Renter is responsible for damage, loss, tickets, tolls and fines during the rental, to the extent the law allows."],
        ["ACCIDENTS", "Report any accident, theft or breakdown to the Business and, where required, the police, right away."],
      ],
    },
    {
      id: "lib_property_lease", name: "Property Lease Agreement", role: "Tenant",
      description: "Short, general lease for a space, unit or storage area",
      termsHeading: "PROPERTY AND LEASE TERMS", termsLabel: "Property, lease dates, rent and deposit",
      termsPlaceholder: "e.g. Storage unit 14, month to month from May 1. $120 per month due on the 1st, $120 deposit.",
      intro: "The Business leases the property described below to the Tenant on these terms.",
      sections: [
        ["RENT", "Rent is due as stated above. Late fees, if any, apply only as the law allows."],
        ["USE", "The property may be used only for the agreed lawful purpose. The Tenant will not create a nuisance or store hazardous materials."],
        ["CARE AND REPAIRS", "The Tenant will keep the property clean, report problems promptly and pay for damage they cause beyond normal wear."],
        ["ACCESS", "The Business may enter to inspect or repair after reasonable notice, or without notice in an emergency."],
        ["DEPOSIT", "Any deposit is held and returned as the law requires, less lawful deductions."],
        ["ENDING", "The lease ends on the stated date or, if month to month, on the written notice the law requires."],
      ],
    },
    {
      id: "lib_vacation_rental", name: "Vacation Rental Agreement", role: "Guest",
      description: "Stay dates, occupancy, house rules, payment and cancellation",
      termsHeading: "STAY DETAILS", termsLabel: "Property, stay dates, guest limit, price and cancellation terms",
      termsPlaceholder: "e.g. Lakeview Cabin, up to 6 guests. $250 per night plus $120 cleaning. Free cancellation up to 14 days before arrival.",
      intro: "The Business provides the Guest with a short-term stay at the property described below on these terms.",
      sections: [
        ["OCCUPANCY", "Only the number of guests stated above may stay. Parties and events are not allowed without written approval."],
        ["HOUSE RULES", "The Guest will follow the posted house rules, respect neighbours and quiet hours, and follow rules on smoking, pets and parking."],
        ["CARE OF THE PROPERTY", "The Guest will leave the property in good condition and is responsible for damage or missing items beyond normal wear."],
        ["CHECK-IN AND CHECK-OUT", "Arrival and departure are at the times the Business provides. Late departure may be charged."],
        ["CANCELLATION", "Cancellations and refunds follow the terms stated above."],
        ["RISK", "The Guest uses the property and its amenities, including any pool, hot tub, dock or fire pit, at their own risk to the extent the law allows, and will supervise children at all times."],
      ],
    },
    {
      id: "lib_event_rental", name: "Event Rental Agreement", role: "Customer",
      description: "Tents, tables, inflatables and other items rented for an event",
      termsHeading: "ITEMS AND EVENT DETAILS", termsLabel: "Items, event date and address, price, deposit and delivery times",
      termsPlaceholder: "e.g. 20x20 tent, 6 tables, 48 chairs for June 14 at 8 Elm Rd. $640 total, $150 deposit. Delivery 9 am, pickup 8 pm.",
      intro: "The Business rents the items described below to the Customer for the event stated.",
      sections: [
        ["DELIVERY AND SETUP", "The Customer will provide a clear, safe and accessible setup area and any power or water needed. The Business may refuse setup where conditions are unsafe."],
        ["USE AND SUPERVISION", "The Customer will follow the safety instructions given, keep items where they were set up and make sure a responsible adult supervises their use."],
        ["WEATHER", "Items must not be used in high wind, lightning or other unsafe weather. Weather changes follow the cancellation terms stated above."],
        ["LOSS OR DAMAGE", "The Customer is responsible for loss or damage from delivery to pickup, apart from normal wear."],
        ["PAYMENT AND CANCELLATION", "The balance is due as stated above. Deposits and cancellations follow the stated terms."],
        ["RISK", "The Customer understands that using rented items involves risk of injury and accepts responsibility for their guests' use, to the extent the law allows."],
      ],
    },
  ]),
  ...group("liability", [
    {
      id: "lib_general_liability_waiver", name: "General Liability Waiver", role: "Participant", minors: true,
      description: "All-purpose waiver and release for an activity or rental",
      termsHeading: "ACTIVITY", termsLabel: "Activity or rental this waiver covers, and its main risks",
      termsPlaceholder: "e.g. Guided kayak tours. Risks include capsizing, cold water, collisions and changing weather.",
      intro: "The Participant wishes to take part in the activity described below, provided by the Business.",
      sections: [
        ["RISKS", "I understand the activity involves risks, including those described above, that can cause property damage, serious injury or death, and that not every risk can be listed or removed."],
        ["ASSUMPTION OF RISK", "I am taking part voluntarily and accept these risks."],
        ["RELEASE", "To the fullest extent the law allows, I release the Business, its owners, employees and agents from claims for injury, loss or damage arising from my participation, including claims based on ordinary negligence. This release does not cover gross negligence, intentional harm or anything the law does not allow to be waived."],
        ["RULES", "I will follow the Business's safety rules and instructions and will stop if I feel unsafe."],
        ["HEALTH", "I am fit to take part and have no condition that would make participation unsafe for me or others."],
        ["MINORS", "If I am signing for a child, I confirm I am their parent or legal guardian and I agree to these terms on their behalf as far as the law allows. Minors: {{minor_names}}"],
      ],
    },
    {
      id: "lib_parental_consent", name: "Parental Consent Form", role: "Parent or guardian", minors: true, kind: "form",
      description: "Parent or guardian permission for a child to take part",
      termsHeading: "ACTIVITY", termsLabel: "Activity, dates and anything parents should know",
      termsPlaceholder: "e.g. Summer climbing camp, July 8–12. Children are supervised by certified staff at all times.",
      intro: "The Parent or guardian gives permission for the child or children named below to take part in the activity described.",
      sections: [
        ["CHILDREN", "Child or children: {{minor_names}}"],
        ["AUTHORITY", "I am the parent or legal guardian of each child named and have the authority to give this consent."],
        ["PERMISSION", "I give permission for each child to take part and I have explained the Business's safety rules to them."],
        ["RISKS", "I understand the activity involves risks of injury and I accept them on the child's behalf as far as the law allows."],
        ["EMERGENCY CARE", "If I cannot be reached in an emergency, I allow the Business to arrange emergency medical care for the child, and I am responsible for its cost."],
        ["HEALTH INFORMATION", "I will tell the Business before the activity about any allergy, medication or condition staff should know about."],
      ],
    },
    {
      id: "lib_injury_waiver", name: "Injury Waiver", role: "Participant", minors: true,
      description: "Release focused on physical injury during an activity",
      termsHeading: "ACTIVITY", termsLabel: "Activity and the injuries that can happen",
      termsPlaceholder: "e.g. Trampoline park jumping. Possible injuries include sprains, fractures, and head, neck or back injuries.",
      intro: "The Participant wishes to take part in the physical activity described below, provided by the Business.",
      sections: [
        ["RISK OF INJURY", "I understand that this activity can cause physical injury, including the injuries described above, and in rare cases permanent disability or death, even when rules are followed."],
        ["PHYSICAL CONDITION", "I am in good health, am not under the influence of alcohol or drugs, and will not take part if I am injured or unwell."],
        ["RELEASE", "To the fullest extent the law allows, I release the Business, its owners, employees and agents from claims for bodily injury arising from my participation, including claims based on ordinary negligence. This does not cover gross negligence, intentional harm or anything the law does not allow to be waived."],
        ["MEDICAL CARE", "I allow the Business to arrange first aid or emergency care for me if needed, and I am responsible for its cost."],
        ["MINORS", "If I am signing for a child, I confirm I am their parent or legal guardian and agree to these terms on their behalf as far as the law allows. Minors: {{minor_names}}"],
      ],
    },
    {
      id: "lib_photo_release", name: "Photo Release", role: "Participant", minors: true,
      description: "Permission to use photos and video of a guest",
      termsHeading: "HOW IMAGES MAY BE USED", termsLabel: "Where photos and video may appear",
      termsPlaceholder: "e.g. On our website, social media pages and printed flyers.",
      intro: "The Participant gives the Business permission to photograph and record them and to use the images as described below.",
      sections: [
        ["PERMISSION", "I allow the Business to take photos and video of me and to use, edit and publish them, with or without my name, in the ways stated above."],
        ["NO PAYMENT", "I will not be paid for this use and I do not have a right to approve the final images."],
        ["WITHDRAWING PERMISSION", "I may withdraw this permission in writing at any time. The Business will stop new uses within a reasonable time; material already printed or published may not be recoverable."],
        ["MINORS", "If I am signing for a child, I confirm I am their parent or legal guardian and give this permission on their behalf. Minors: {{minor_names}}"],
      ],
    },
    {
      id: "lib_assumption_of_risk", name: "Assumption of Risk", role: "Participant", minors: true,
      description: "Guest confirms understanding and accepting an activity's risks",
      termsHeading: "ACTIVITY AND RISKS", termsLabel: "Activity and the specific risks to accept",
      termsPlaceholder: "e.g. ATV trail rides. Risks include rollovers, collisions, uneven terrain, dust and wildlife.",
      intro: "The Participant confirms their understanding of the risks of the activity described below, provided by the Business.",
      sections: [
        ["UNDERSTANDING", "I have read the risks described above. I understand they are part of the activity and cannot be removed without changing it."],
        ["VOLUNTARY CHOICE", "I am choosing to take part freely. I can decline or stop at any time."],
        ["ACCEPTANCE", "I accept the risks of the activity, known and unknown, and take responsibility for my own safety and conduct, to the extent the law allows."],
        ["SAFETY", "I will use the safety equipment provided, follow instructions and tell staff about any hazard I notice."],
        ["MINORS", "If I am signing for a child, I confirm I am their parent or legal guardian and accept these risks on their behalf as far as the law allows. Minors: {{minor_names}}"],
      ],
    },
  ]),
  ...group("financial", [
    {
      id: "lib_payment_agreement", name: "Payment Agreement", role: "Payer",
      description: "Payment plan for an amount owed",
      termsHeading: "AMOUNT AND SCHEDULE", termsLabel: "Amount owed, payment amounts and due dates",
      termsPlaceholder: "e.g. $1,200 owed for invoice 1042. Four payments of $300 due on the 1st of each month from July 1.",
      intro: "The Payer owes the Business the amount below and agrees to pay it on this schedule.",
      sections: [
        ["PAYMENTS", "The Payer will make each payment in full by its due date, using a payment method the Business accepts."],
        ["EARLY PAYMENT", "The Payer may pay early in whole or in part without penalty."],
        ["MISSED PAYMENTS", "If a payment is more than 10 days late, the Business may give written notice and, if it is not then paid promptly, require the remaining balance. Late fees or interest apply only if stated above and allowed by law."],
        ["ACKNOWLEDGMENT OF DEBT", "The Payer confirms the amount stated above is owed."],
      ],
    },
    {
      id: "lib_promissory_note", name: "Promissory Note", role: "Borrower",
      description: "Borrower's written promise to repay a loan",
      termsHeading: "LOAN TERMS", termsLabel: "Amount, interest rate, repayment schedule and final due date",
      termsPlaceholder: "e.g. $5,000 at 5% simple annual interest, repaid at $450 per month, paid in full by June 1, 2028.",
      intro: "For value received, the Borrower promises to pay the Business the amount below on these terms.",
      sections: [
        ["PROMISE TO PAY", "The Borrower will repay the principal and any interest stated above on the stated schedule."],
        ["PREPAYMENT", "The Borrower may repay early without penalty."],
        ["DEFAULT", "If a payment is missed and not made good within 15 days after written notice, the Business may require the whole unpaid balance."],
        ["INTEREST LIMIT", "Interest will never be more than the highest rate the law allows."],
        ["TRANSFER", "The Business may transfer this note. The Borrower may not transfer their duties without written consent."],
      ],
    },
    {
      id: "lib_invoice", name: "Invoice", role: "Customer", kind: "form",
      description: "Invoice for a customer to approve by signing",
      termsHeading: "INVOICE DETAILS", termsLabel: "Invoice number, items, total and due date",
      termsPlaceholder: "e.g. Invoice 1042. Bounce house rental $180, delivery $40. Total $220, due on receipt.",
      intro: "The Business invoices the Customer for the goods or services below.",
      sections: [
        ["APPROVAL", "By signing, the Customer confirms the goods or services listed were ordered or received and that the total stated above is correct."],
        ["PAYMENT", "The Customer will pay the total by the due date using a payment method the Business accepts."],
        ["QUESTIONS", "Any question about this invoice should be raised with the Business before the due date."],
      ],
    },
    {
      id: "lib_bill_of_sale", name: "Bill of Sale", role: "Buyer",
      description: "Records the sale and transfer of an item",
      termsHeading: "ITEM AND PRICE", termsLabel: "Item sold (with serial or ID number), price and how it was paid",
      termsPlaceholder: "e.g. 2019 Yamaha golf cart, serial JW9-401882. $4,500 paid in full by bank transfer.",
      intro: "The Business sells and transfers the item below to the Buyer.",
      sections: [
        ["TRANSFER", "On receiving the price stated above, the Business transfers ownership of the item to the Buyer."],
        ["SELLER'S STATEMENTS", "The Business states that it owns the item, has the right to sell it, and that it is free of liens unless stated above."],
        ["CONDITION", "Unless a written warranty is stated above, the item is sold as is, to the extent the law allows."],
        ["RECEIPT", "The Buyer confirms receiving the item."],
      ],
    },
    {
      id: "lib_card_authorization", name: "Credit Card Authorization", role: "Cardholder", kind: "form",
      description: "Cardholder's permission to charge a card",
      termsHeading: "WHAT MAY BE CHARGED", termsLabel: "What the card may be charged for, and any maximum amount",
      termsPlaceholder: "e.g. Rental fees, plus damage or late fees up to $500 under the rental agreement.",
      intro: "The Cardholder allows the Business to charge their payment card as described below.",
      sections: [
        ["AUTHORIZATION", "I authorize the Business to charge the payment card I provide through its secure payment system for the amounts described above."],
        ["CARDHOLDER", "I am the cardholder or am authorized to use the card."],
        ["CARD DETAILS", "Card numbers and security codes must not be written in this document."],
        ["ENDING THIS AUTHORIZATION", "I may cancel this authorization for future charges by written notice to the Business. Charges already properly made remain due."],
      ],
    },
  ]),
  ...group("operations", [
    {
      id: "lib_incident_report", name: "Incident Report", role: "Person reporting", kind: "form",
      description: "Signed record of an accident, injury or damage",
      termsHeading: "WHAT HAPPENED", termsLabel: "Date, time, place, people involved and what happened",
      termsPlaceholder: "e.g. June 3, about 2:15 pm at the dock. A guest slipped on the ramp and scraped a knee. First aid given by staff.",
      intro: "This report records the incident described below.",
      sections: [
        ["STATEMENT", "The description above is my honest account of what I saw or experienced."],
        ["ACTION TAKEN", "Any first aid, repairs or other steps taken are noted above."],
        ["NOT AN ADMISSION", "This report records facts only. It is not an admission of fault by anyone and does not waive any right or claim."],
        ["FOLLOW-UP", "The Business may contact me if it needs more information."],
      ],
    },
    {
      id: "lib_inspection_checklist", name: "Inspection Checklist", role: "Inspector", kind: "form",
      description: "Signed record that an inspection was completed",
      termsHeading: "ITEMS INSPECTED AND RESULTS", termsLabel: "What was inspected, each check and its result",
      termsPlaceholder: "e.g. Boat 3 — hull: OK. Life jackets (6): OK. Fuel line: OK. Fire extinguisher: replace by August.",
      intro: "This checklist records the inspection described below.",
      sections: [
        ["COMPLETED", "I carried out each check listed above on the date shown and recorded the results accurately."],
        ["DEFECTS", "Anything found unsafe or not working is noted above and has been reported to the Business. Unsafe items must not be used until fixed."],
        ["SCOPE", "This record covers only the items listed and their condition at the time of inspection."],
      ],
    },
    {
      id: "lib_equipment_handover", name: "Equipment Handover", role: "Recipient", kind: "form",
      description: "Confirms who received equipment and in what condition",
      termsHeading: "EQUIPMENT HANDED OVER", termsLabel: "Items, serial numbers and condition at handover",
      termsPlaceholder: "e.g. Radio set 4 (serial R-2281), charger and 2 batteries. All working, light scratches on the case.",
      intro: "The Business hands over the equipment below to the Recipient.",
      sections: [
        ["RECEIPT", "I received the items listed above in the condition described."],
        ["CARE", "I will use the items properly, keep them secure and report loss, damage or faults right away."],
        ["RETURN", "I will return the items when asked or when my need for them ends, in the same condition apart from normal wear."],
      ],
    },
    {
      id: "lib_delivery_confirmation", name: "Delivery Confirmation", role: "Recipient", kind: "form",
      description: "Proof that goods were delivered and received",
      termsHeading: "DELIVERY DETAILS", termsLabel: "What was delivered, where, and any order number",
      termsPlaceholder: "e.g. Order 5567: 40 folding chairs and 5 round tables delivered to 22 Park Ave.",
      intro: "This confirms delivery of the goods below by the Business.",
      sections: [
        ["RECEIVED", "I received the goods listed above at the stated address on the date shown."],
        ["CONDITION", "The goods appeared complete and undamaged, except for anything I report to the Business in writing within 2 days."],
        ["AUTHORITY", "I am the customer or am authorized to accept delivery for them."],
      ],
    },
    {
      id: "lib_purchase_order", name: "Purchase Order", role: "Supplier",
      description: "Order for goods or services for a supplier to accept",
      termsHeading: "ORDER", termsLabel: "Order number, items, quantities, prices and delivery date",
      termsPlaceholder: "e.g. PO 318: 12 life jackets (adult L) at $42 each, total $504. Deliver by May 20.",
      intro: "The Business orders the goods or services below from the Supplier.",
      sections: [
        ["ACCEPTANCE", "By signing, the Supplier accepts this order at the prices and delivery date stated above."],
        ["DELIVERY", "The Supplier will deliver on time to the Business's address unless another address is stated. The Supplier will tell the Business promptly about any delay."],
        ["QUALITY", "Goods must be new, match the description and be free from defects. The Business may reject goods that do not."],
        ["PAYMENT", "The Business will pay within 30 days after receiving conforming goods and a correct invoice, unless stated otherwise above."],
        ["CHANGES", "Changes to this order must be agreed in writing."],
      ],
    },
  ]),
  ...group("sales", [
    {
      id: "lib_sales_agreement", name: "Sales Agreement", role: "Buyer",
      description: "Sale of goods: price, delivery, payment and returns",
      termsHeading: "GOODS AND PRICE", termsLabel: "Goods, price, payment and delivery terms",
      termsPlaceholder: "e.g. Two paddleboards with paddles for $1,100. 50% on signing, balance at pickup on April 12.",
      intro: "The Business agrees to sell, and the Buyer agrees to buy, the goods below.",
      sections: [
        ["PAYMENT", "The Buyer will pay the price as stated above."],
        ["DELIVERY", "The goods are delivered or made available as stated above. Risk of loss passes to the Buyer on delivery or pickup."],
        ["OWNERSHIP", "Ownership passes to the Buyer when the price is paid in full."],
        ["WARRANTY", "The Business states that it has the right to sell the goods. Any other warranty applies only if stated above or required by law."],
        ["RETURNS", "Returns and refunds follow the terms stated above and applicable law."],
      ],
    },
    {
      id: "lib_proposal", name: "Proposal", role: "Client",
      description: "Proposed work and price for a client to accept",
      termsHeading: "PROPOSED WORK AND PRICE", termsLabel: "What you propose, the price and how long the proposal is open",
      termsPlaceholder: "e.g. Full event setup for a 150-guest reception: tent, lighting, dance floor. $6,800. Valid for 30 days.",
      intro: "The Business proposes to provide the Client with the work below.",
      sections: [
        ["VALIDITY", "This proposal is open for the period stated above. After that, prices and availability may change."],
        ["ACCEPTANCE", "By signing, the Client accepts this proposal and asks the Business to proceed on these terms."],
        ["WHAT IS NOT INCLUDED", "Anything not described above is not included and will be quoted separately."],
        ["PAYMENT", "Payment is due as stated above."],
      ],
    },
    {
      id: "lib_estimate", name: "Estimate", role: "Customer", kind: "form",
      description: "Estimated cost for a customer to approve",
      termsHeading: "ESTIMATE", termsLabel: "Work or goods, estimated cost and what it assumes",
      termsPlaceholder: "e.g. Fence repair, about 40 feet: materials $600, labour $900. Estimated total $1,500, assuming posts are sound.",
      intro: "The Business estimates the cost of the work or goods below for the Customer.",
      sections: [
        ["ESTIMATE ONLY", "This is an estimate, not a fixed price. The final cost may differ if conditions, quantities or the Customer's requests change."],
        ["CHANGES IN COST", "The Business will tell the Customer and get approval before doing work expected to cost more than 10% above this estimate."],
        ["APPROVAL", "By signing, the Customer approves this estimate and the Business may schedule the work."],
      ],
    },
    {
      id: "lib_work_authorization", name: "Work Authorization", role: "Customer",
      description: "Customer's go-ahead for work to begin",
      termsHeading: "AUTHORIZED WORK", termsLabel: "Work authorized, location and agreed or estimated price",
      termsPlaceholder: "e.g. Replace the pool pump at 9 Birch Ln. Parts and labour not to exceed $850.",
      intro: "The Customer authorizes the Business to carry out the work below.",
      sections: [
        ["AUTHORIZATION", "I authorize the Business to do the work described above and to buy the parts and materials needed for it."],
        ["ACCESS", "I will give the Business access to the location and confirm I have the right to approve work there."],
        ["ADDITIONAL WORK", "Work beyond what is described above needs my approval first."],
        ["PAYMENT", "I will pay for the authorized work when it is completed, unless other terms are stated above."],
      ],
    },
    {
      id: "lib_change_order", name: "Change Order", role: "Customer",
      description: "Agreed change to the work, price or schedule of an existing job",
      termsHeading: "CHANGE", termsLabel: "Original agreement, what is changing, and the effect on price and schedule",
      termsPlaceholder: "e.g. Deck contract dated March 2. Add built-in bench: +$700, completion moves to April 30.",
      intro: "The Business and the Customer agree to change their existing agreement as described below.",
      sections: [
        ["EFFECT", "The original agreement is changed only as stated above. All its other terms stay the same."],
        ["PRICE AND SCHEDULE", "The price and completion date are adjusted as stated above."],
        ["APPROVAL", "The changed work may begin once this change order is signed."],
      ],
    },
  ]),
  ...group("legal", [
    {
      id: "lib_settlement_agreement", name: "Settlement Agreement", role: "Other party",
      description: "Resolves a dispute on agreed terms",
      termsHeading: "DISPUTE AND SETTLEMENT TERMS", termsLabel: "The dispute, what each side will do, and by when",
      termsPlaceholder: "e.g. Dispute over damage to a rented trailer on May 4. Other party pays $900 by June 30.",
      intro: "The Business and the Other party wish to resolve the dispute below without further proceedings.",
      sections: [
        ["SETTLEMENT", "Each party will do what is stated above by the stated dates."],
        ["RELEASE", "Once those terms are carried out, each party releases the other from claims arising from the dispute described above, to the extent the law allows. Claims that cannot legally be released are not affected."],
        ["NO ADMISSION", "This settlement is a compromise and is not an admission of fault by either party."],
        ["VOLUNTARY", "Each party has read this agreement, had the chance to get independent legal advice and signs it voluntarily."],
      ],
    },
    {
      id: "lib_cancellation_agreement", name: "Cancellation Agreement", role: "Other party",
      description: "Ends an existing agreement by mutual consent",
      termsHeading: "AGREEMENT BEING CANCELLED", termsLabel: "Agreement being cancelled, end date and any final payment or refund",
      termsPlaceholder: "e.g. Venue rental agreement dated Jan 10 ends on March 1. $400 of the deposit is refunded within 14 days.",
      intro: "The Business and the Other party agree to end the agreement identified below.",
      sections: [
        ["CANCELLATION", "The agreement identified above ends on the stated date."],
        ["FINAL AMOUNTS", "Any final payment or refund stated above settles what the parties owe each other under that agreement."],
        ["CONTINUING TERMS", "Duties that are meant to continue after the agreement ends, such as confidentiality, remain in effect."],
        ["RETURN OF PROPERTY", "Each party will return the other's property promptly."],
      ],
    },
    {
      id: "lib_confidentiality_agreement", name: "Confidentiality Agreement", role: "Recipient",
      description: "One-way promise to keep your business information private",
      termsHeading: "INFORMATION AND PURPOSE", termsLabel: "What information is covered, why it is shared, and for how long",
      termsPlaceholder: "e.g. Customer lists and pricing shared for bookkeeping work. Kept confidential for 2 years after the work ends.",
      intro: "The Business will share non-public information with the Recipient, who agrees to protect it as follows.",
      sections: [
        ["DUTY", "The Recipient will keep the Business's non-public information private, use it only for the purpose stated above and not share it without written permission."],
        ["CARE", "The Recipient will protect the information with at least reasonable care and tell the Business promptly about any unauthorized use or disclosure."],
        ["EXCLUSIONS", "This does not cover information that is public through no fault of the Recipient, was already lawfully known, or must be disclosed by law. Nothing here limits rights the law protects, including reporting to government agencies."],
        ["RETURN", "On request, the Recipient will return or delete the information."],
      ],
    },
    {
      id: "lib_ip_assignment", name: "Intellectual Property Assignment", role: "Creator",
      description: "Transfers ownership of created work to your business",
      termsHeading: "WORK BEING ASSIGNED", termsLabel: "Work being transferred and what is paid for it",
      termsPlaceholder: "e.g. Logo, website photos and promotional video created in May 2027, for the $1,500 already paid.",
      intro: "The Creator transfers to the Business the rights in the work below.",
      sections: [
        ["ASSIGNMENT", "In exchange for the payment stated above, the Creator assigns to the Business all rights, title and interest in the work, including copyright, everywhere and for the full term of those rights."],
        ["ORIGINAL WORK", "The Creator states that the work is their own, does not knowingly copy anyone else's, and that they have the right to make this transfer."],
        ["FURTHER HELP", "The Creator will sign any further documents reasonably needed to record this transfer."],
        ["PORTFOLIO", "The Creator may show the work in their portfolio unless the Business asks in writing that they not."],
      ],
    },
    {
      id: "lib_release_of_claims", name: "Release of Claims", role: "Releasing party",
      description: "Gives up specific claims in exchange for something of value",
      termsHeading: "WHAT IS RELEASED AND WHAT IS GIVEN", termsLabel: "The event or claims released, and what is given in return",
      termsPlaceholder: "e.g. All claims from the kayak rental on July 9, in exchange for a full refund of $140.",
      intro: "The Releasing party gives up the claims described below against the Business.",
      sections: [
        ["RELEASE", "In exchange for what is stated above, I release the Business, its owners, employees and agents from the claims described above, to the extent the law allows."],
        ["LIMITS", "This release does not cover claims that cannot legally be released, or claims arising after the date I sign."],
        ["FULL UNDERSTANDING", "I have read this release, understand that I am giving up legal rights, had the chance to get independent legal advice and sign voluntarily."],
        ["NO ADMISSION", "This release is not an admission of fault by anyone."],
      ],
    },
  ]),
  ...group("real_estate", [
    {
      id: "lib_residential_lease", name: "Residential Lease", role: "Tenant",
      description: "Lease for a home or apartment",
      termsHeading: "HOME AND LEASE TERMS", termsLabel: "Address, lease dates, rent, deposit and who pays utilities",
      termsPlaceholder: "e.g. 14 Maple St, Unit B. June 1, 2027 – May 31, 2028. $1,450 per month due on the 1st, $1,450 deposit. Tenant pays electricity.",
      intro: "The Business, as landlord, leases the home below to the Tenant.",
      sections: [
        ["RENT", "Rent is due as stated above. Late fees apply only as stated above and allowed by law."],
        ["DEPOSIT", "The security deposit is held and returned as the law requires, less lawful deductions for unpaid rent or damage beyond normal wear."],
        ["USE AND OCCUPANTS", "The home is for residential use by the Tenant and approved occupants. Subletting needs the landlord's written consent."],
        ["CARE AND REPAIRS", "The Tenant will keep the home clean and report needed repairs promptly. The landlord will keep the home in the condition the law requires."],
        ["ENTRY", "The landlord may enter for repairs or inspection after the notice the law requires, or without notice in an emergency."],
        ["ENDING", "The lease ends on the stated date unless renewed. Either party must give the notice the law requires."],
      ],
    },
    {
      id: "lib_commercial_lease", name: "Commercial Lease", role: "Tenant",
      description: "Lease for a shop, office or other business space",
      termsHeading: "PREMISES AND LEASE TERMS", termsLabel: "Premises, permitted use, lease dates, rent and deposit",
      termsPlaceholder: "e.g. Suite 3, 200 Harbor Rd, for retail use. 3 years from July 1, 2027. $2,800 per month plus utilities, $5,600 deposit.",
      intro: "The Business, as landlord, leases the premises below to the Tenant for business use.",
      sections: [
        ["RENT AND CHARGES", "The Tenant will pay the rent and other charges stated above when due."],
        ["PERMITTED USE", "The premises may be used only for the purpose stated above, in line with applicable law and building rules."],
        ["MAINTENANCE", "The Tenant keeps the interior in good repair. The landlord maintains the structure and common areas unless stated otherwise above."],
        ["ALTERATIONS", "The Tenant needs the landlord's written consent before making alterations or putting up signs."],
        ["INSURANCE", "The Tenant will carry liability insurance for its business at the premises and give proof on request."],
        ["DEFAULT", "If the Tenant does not pay rent or correct another breach within a reasonable time after written notice, the landlord may use the remedies the law allows."],
      ],
    },
    {
      id: "lib_rental_application", name: "Rental Application", role: "Applicant", kind: "form",
      description: "Applicant's certification and permission to verify their details",
      termsHeading: "PROPERTY", termsLabel: "Property applied for, rent, and any application fee",
      termsPlaceholder: "e.g. 14 Maple St, Unit B at $1,450 per month. $35 application fee, non-refundable.",
      intro: "The Applicant is applying to the Business to rent the property below.",
      sections: [
        ["ACCURACY", "The information I give the landlord with this application is true and complete. False information may lead to my application being rejected or a lease being ended."],
        ["VERIFICATION", "I allow the landlord to contact my employer, past landlords and references to confirm my information. Any credit or background check requires the notice and consent the law requires."],
        ["NOT A LEASE", "This application does not reserve the property or create a lease."],
        ["FAIR HOUSING", "The landlord considers applicants without regard to characteristics protected by law."],
      ],
    },
    {
      id: "lib_eviction_notice", name: "Eviction Notice", role: "Tenant", kind: "notice",
      description: "Written notice to a tenant to fix a problem or move out",
      termsHeading: "REASON AND DEADLINE", termsLabel: "Property, reason for the notice, amount owed if any, and the deadline",
      termsPlaceholder: "e.g. 14 Maple St, Unit B. Rent of $1,450 for July is unpaid. Pay in full or move out within the number of days your state requires.",
      intro: "The Business, as landlord, gives the Tenant this notice about the property below.",
      sections: [
        ["WHAT IS REQUIRED", "The Tenant must do what is stated above by the stated deadline."],
        ["IF NOT DONE", "If it is not done by the deadline, the landlord may start a court case to recover the property and amounts owed. Only a court can order an eviction."],
        ["IMPORTANT", "Notice periods, required wording and how a notice must be delivered are set by state and local law and differ widely. An electronic notice may not count as legal delivery. Confirm the requirements with an attorney before sending this notice."],
      ],
    },
    {
      id: "lib_lease_renewal", name: "Lease Renewal", role: "Tenant",
      description: "Extends an existing lease on updated terms",
      termsHeading: "RENEWAL TERMS", termsLabel: "Original lease, new end date, new rent and any other changes",
      termsPlaceholder: "e.g. Lease dated June 1, 2027 for 14 Maple St, Unit B is extended to May 31, 2029 at $1,495 per month.",
      intro: "The Business, as landlord, and the Tenant agree to renew their existing lease as described below.",
      sections: [
        ["RENEWAL", "The lease identified above continues for the new term stated above."],
        ["CHANGES", "Rent and any other changes are as stated above. All other terms of the lease stay the same."],
        ["DEPOSIT", "The existing security deposit continues to be held under the lease."],
      ],
    },
  ]),
  ...group("events", [
    {
      id: "lib_wedding_contract", name: "Wedding Contract", role: "Client",
      description: "Services for a wedding: date, price, deposit and cancellation",
      termsHeading: "WEDDING DETAILS", termsLabel: "Date, location, services, price, deposit and cancellation terms",
      termsPlaceholder: "e.g. Sept 18, 2027 at Willow Farm. Day-of coordination, 10 hours, $2,400. $600 deposit; balance due 30 days before.",
      intro: "The Business will provide the wedding services below to the Client.",
      sections: [
        ["SERVICES", "The Business will provide the services stated above on the wedding date."],
        ["PAYMENT", "The deposit holds the date. The balance is due as stated above."],
        ["CHANGES", "Changes to the date, location or services must be agreed in writing and may change the price."],
        ["CANCELLATION", "Cancellations and refunds follow the terms stated above."],
        ["EVENTS OUTSIDE OUR CONTROL", "If severe weather, illness, venue closure or another event outside either party's control prevents performance, the parties will try to reschedule; otherwise amounts paid for services not provided are refunded, less non-recoverable costs."],
        ["COOPERATION", "The Client will give the Business the timeline, contacts and access it needs."],
      ],
    },
    {
      id: "lib_photography_contract", name: "Photography Contract", role: "Client",
      description: "Shoot details, delivery of images and usage rights",
      termsHeading: "SHOOT DETAILS", termsLabel: "Date, location, hours, what is delivered, price and deposit",
      termsPlaceholder: "e.g. Family session on Oct 3 at Shoreline Park, 1 hour. 40 edited digital images within 3 weeks. $350, $100 deposit.",
      intro: "The Business will provide the photography services below to the Client.",
      sections: [
        ["COVERAGE", "The Business will photograph the session or event as stated above. Specific shots cannot be guaranteed."],
        ["DELIVERY", "Edited images are delivered as stated above. Unedited files are not provided unless stated."],
        ["COPYRIGHT AND USE", "The Business keeps the copyright. The Client receives a licence to use the delivered images for personal, non-commercial purposes."],
        ["PORTFOLIO USE", "The Business may use images in its portfolio and marketing unless the Client asks in writing that it not."],
        ["PAYMENT AND CANCELLATION", "The deposit holds the date. Payment, rescheduling and cancellation follow the terms stated above."],
        ["LIMIT", "If images are lost or cannot be delivered for a reason within the Business's control, its responsibility is limited to refunding amounts paid, to the extent the law allows."],
      ],
    },
    {
      id: "lib_catering_agreement", name: "Catering Agreement", role: "Client",
      description: "Menu, guest count, service and payment for a catered event",
      termsHeading: "EVENT AND MENU", termsLabel: "Date, location, guest count, menu, price and deposit",
      termsPlaceholder: "e.g. Aug 22 at 31 Lake Dr, 80 guests, buffet menu B at $38 per person. 25% deposit; final count due 10 days before.",
      intro: "The Business will provide the catering services below to the Client.",
      sections: [
        ["GUEST COUNT", "The Client will confirm the final guest count by the date stated above. Charges are based on that count or the actual number served, whichever is higher."],
        ["ALLERGIES", "The Client will tell the Business in advance about allergies and dietary needs. Food is prepared in a kitchen that handles common allergens, and the Business cannot guarantee that any item is allergen-free."],
        ["SERVICE", "The Business will provide the staff, equipment and service stated above. The Client will provide access to the location."],
        ["LEFTOVERS", "For food-safety reasons, leftover food is handled as the Business decides."],
        ["PAYMENT AND CANCELLATION", "Payment and cancellation follow the terms stated above."],
      ],
    },
    {
      id: "lib_venue_rental", name: "Venue Rental Agreement", role: "Renter",
      description: "Use of a venue: date, hours, capacity, rules and deposit",
      termsHeading: "VENUE AND EVENT DETAILS", termsLabel: "Venue, date, hours, guest limit, price and deposit",
      termsPlaceholder: "e.g. The Barn at Willow Farm, May 9, 2 pm–11 pm, up to 120 guests. $3,200 plus $500 refundable damage deposit.",
      intro: "The Business rents the venue below to the Renter for the event stated.",
      sections: [
        ["USE", "The venue may be used only on the date and hours stated above, for the stated event, and within the guest limit."],
        ["RULES", "The Renter and their guests will follow the venue's rules, including those on noise, alcohol, decorations, smoking and open flames, and all applicable laws."],
        ["VENDORS", "Outside vendors need the Business's approval and must follow venue rules."],
        ["DAMAGE AND CLEANUP", "The Renter will leave the venue in the condition received and is responsible for damage caused by their guests and vendors. The damage deposit is returned after inspection, less amounts owed."],
        ["CANCELLATION", "Cancellations and refunds follow the terms stated above."],
        ["RESPONSIBILITY", "The Renter is responsible for the conduct and safety of their guests, to the extent the law allows."],
      ],
    },
    {
      id: "lib_entertainment_agreement", name: "Entertainment Agreement", role: "Client",
      description: "Booking for a DJ, band or performer",
      termsHeading: "PERFORMANCE DETAILS", termsLabel: "Date, location, performance times, fee and deposit",
      termsPlaceholder: "e.g. DJ set on Nov 6 at Harbor Hall, 7 pm–11 pm. $900, $250 deposit, balance due on the day.",
      intro: "The Business will provide the entertainment below for the Client's event.",
      sections: [
        ["PERFORMANCE", "The Business will perform at the date, place and times stated above."],
        ["WHAT THE CLIENT PROVIDES", "The Client will provide safe access, adequate power, a covered performance area if outdoors, and any permits needed."],
        ["SAFETY", "The performer may pause or stop if conditions become unsafe for people or equipment."],
        ["PAYMENT AND CANCELLATION", "The deposit holds the date. Payment and cancellation follow the terms stated above."],
        ["EVENTS OUTSIDE OUR CONTROL", "If illness, severe weather or another event outside either party's control prevents the performance, the parties will try to reschedule; otherwise amounts paid for the performance are refunded."],
      ],
    },
  ]),
];

const CLOSING: Record<AgreementKind, [string, string][]> = {
  agreement: [
    ["GENERAL TERMS", "This document, including the details stated above, is the whole agreement between the parties on this subject and can be changed only in writing accepted by both. If any part cannot be enforced, the rest stays in effect. It is governed by the laws of {{state}}."],
    ["ACCEPTANCE BY THE BUSINESS", "{{host_name}} offers these terms by sending this document for signature and agrees to them when it is signed."],
  ],
  notice: [
    ["ACKNOWLEDGMENT OF RECEIPT", "By signing, the recipient confirms receiving this notice. Signing confirms receipt only; it is not agreement with the contents and does not give up any right."],
  ],
  form: [
    ["CONFIRMATION", "By signing, I confirm that I have read this document and that the statements I make in it are true."],
  ],
};

/** Full starter text for one agreement, with business and signer details left as fill-in tags. */
export function agreementContent(t: AgreementTemplate): string {
  const numbered = [...t.sections, ...CLOSING[t.kind]]
    .map(([heading, text], i) => `${i + 1}. ${heading}\n${text}`)
    .join("\n\n");
  return `${t.name.toUpperCase()}

Business: {{host_name}}
Business address: {{address_redacted}}
${t.role}: {{customer_name}}
Date: {{date}}
State: {{state}}

${t.intro} In this document, "the Business" means {{host_name}} and "the ${t.role}" means the person signing.

${t.termsHeading}
{{${AGREEMENT_TERMS_VARIABLE}}}

${numbered}

ELECTRONIC SIGNATURE
I understand that my electronic signature records my agreement to this document and is kept with its signing time. I may ask the Business for a copy.

ATTORNEY REVIEW REQUIRED: This editable starting-point template is not legal advice and may not suit your situation or state. Have a licensed attorney review it before use.`;
}
