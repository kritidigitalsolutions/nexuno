import { FAQ_CATEGORIES } from '../models/Faq.js';

const faqSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    order: { type: 'number' },
    question: { type: 'string' },
    answer: { type: 'string' },
    category: { type: 'string' },
    updatedAt: { type: ['string', 'null'] },
  },
};

/**
 * Registers public consumer-app endpoints for Terms & Conditions, FAQs, and Help & Support.
 */
export function createAppSupportRoutes(appSupportService) {
  return async function appSupportRoutes(fastify) {
    /**
     * GET /api/app/terms-and-conditions
     */
    fastify.get(
      '/terms-and-conditions',
      {
        schema: {
          tags: ['App Content'],
          summary: 'Get Terms & Conditions',
          description: 'Published Terms & Conditions for the app.',
          response: {
            200: {
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                data: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    intro: { type: 'string' },
                    items: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          order: { type: 'number' },
                          title: { type: 'string' },
                          text: { type: 'string' },
                        },
                      },
                    },
                    contactEmail: { type: 'string' },
                    footer: { type: 'string' },
                    body: { type: 'string' },
                    version: { type: 'string' },
                    effectiveDate: { type: 'string' },
                    updatedAt: { type: ['string', 'null'] },
                  },
                },
              },
            },
          },
        },
      },
      async () => {
        const data = await appSupportService.getTermsAndConditions();
        return { success: true, data };
      }
    );

    /**
     * GET /api/app/faqs
     */
    fastify.get(
      '/faqs',
      {
        schema: {
          tags: ['App Content'],
          summary: 'List FAQs',
          description: 'Published FAQs. Optional `category` and `search`.',
          querystring: {
            type: 'object',
            properties: {
              category: { type: 'string', enum: FAQ_CATEGORIES },
              search: { type: 'string' },
            },
          },
          response: {
            200: {
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                data: { type: 'array', items: faqSchema },
                total: { type: 'number' },
              },
            },
          },
        },
      },
      async request => {
        const data = await appSupportService.listFaqs(request.query);
        return { success: true, data, total: data.length };
      }
    );

    /**
     * GET /api/app/help-support
     */
    fastify.get(
      '/help-support',
      {
        schema: {
          tags: ['App Content'],
          summary: 'Get Help & Support screen',
          description: 'Banner text, support email, issue types and FAQs.',
          querystring: {
            type: 'object',
            properties: {
              category: { type: 'string', enum: FAQ_CATEGORIES },
              search: { type: 'string' },
            },
          },
          response: {
            200: {
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                data: {
                  type: 'object',
                  properties: {
                    heading: { type: 'string' },
                    subtitle: { type: 'string' },
                    actionLabel: { type: 'string' },
                    supportEmail: { type: 'string' },
                    issueTypes: { type: 'array', items: { type: 'string' } },
                    faqs: { type: 'array', items: faqSchema },
                  },
                },
              },
            },
          },
        },
      },
      async request => {
        const data = await appSupportService.getHelpAndSupport(request.query);
        return { success: true, data };
      }
    );

    /**
     * POST /api/app/help-support
     * Submits a Contact Support request from the Help & Support screen.
     */
    fastify.post(
      '/help-support',
      {
        schema: {
          tags: ['App Content'],
          summary: 'Submit Contact Support ticket',
          description: 'Contact Support form.',
          body: {
            type: 'object',
            required: ['subject', 'email', 'message'],
            properties: {
              subject: { type: 'string', minLength: 1, maxLength: 160 },
              email: { type: 'string', minLength: 3, maxLength: 200 },
              type: { type: 'string', enum: FAQ_CATEGORIES, default: 'Other' },
              message: { type: 'string', minLength: 1, maxLength: 5000 },
            },
          },
          response: {
            201: {
              type: 'object',
              properties: {
                success: { type: 'boolean' },
                message: { type: 'string' },
                data: {
                  type: 'object',
                  properties: {
                    id: { type: 'string' },
                    subject: { type: 'string' },
                    email: { type: 'string' },
                    type: { type: 'string' },
                    message: { type: 'string' },
                    state: { type: 'string' },
                    createdAt: { type: 'string' },
                  },
                },
              },
            },
          },
        },
      },
      async (request, reply) => {
        const ticket = await appSupportService.createSupportTicket(request.body);
        return reply.status(201).send({
          success: true,
          message: 'Your support request has been submitted.',
          data: ticket,
        });
      }
    );
  };
}
