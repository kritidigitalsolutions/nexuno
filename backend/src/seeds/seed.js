import { Faq } from '../models/Faq.js';
import { TermsAndConditions } from '../models/TermsAndConditions.js';
import { DEFAULT_FAQS, DEFAULT_TERMS_AND_CONDITIONS } from './seedData.js';

/**
 * Seeds default Terms & Conditions and FAQs idempotently.
 */
export async function seedAppSupportData({
  TermsModel = TermsAndConditions,
  FaqModel = Faq,
  overwrite = false,
} = {}) {
  let termsSeeded = false;
  const existingTerms = await TermsModel.findOne({ key: DEFAULT_TERMS_AND_CONDITIONS.key }).lean();

  if (!existingTerms) {
    await TermsModel.create(DEFAULT_TERMS_AND_CONDITIONS);
    termsSeeded = true;
  } else if (overwrite) {
    await TermsModel.updateOne(
      { key: DEFAULT_TERMS_AND_CONDITIONS.key },
      { $set: DEFAULT_TERMS_AND_CONDITIONS }
    );
    termsSeeded = true;
  }

  let faqsCreated = 0;
  let faqsUpdated = 0;

  for (const faq of DEFAULT_FAQS) {
    const existingFaq = await FaqModel.findOne({ question: faq.question }).lean();
    if (!existingFaq) {
      await FaqModel.create(faq);
      faqsCreated += 1;
    } else if (overwrite) {
      await FaqModel.updateOne({ _id: existingFaq._id }, { $set: faq });
      faqsUpdated += 1;
    }
  }

  return { termsSeeded, faqsCreated, faqsUpdated };
}
