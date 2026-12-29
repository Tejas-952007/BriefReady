import crypto from 'node:crypto';
import {
  ConfirmedRequirement,
  MissingRequirement,
  PendingDecisionItem,
  ProjectType,
  UnclearRequirement,
} from '../types/analysis.js';

const NOT_MENTIONED = 'Not mentioned in the original request.';

export interface MissingTemplate {
  key: string;
  title: string;
  whyItMatters: string;
  suggestedQuestion: string;
  /** Keywords in request text or extracted titles that indicate this topic was already addressed */
  satisfiedByKeywords: string[];
  /** Impact rank (lower number = higher priority) */
  priorityRank: number;
}

const COMMON_TEMPLATES: MissingTemplate[] = [
  {
    key: 'budget',
    title: 'Project Budget',
    whyItMatters: 'Defines scope boundaries and feasible technical options.',
    suggestedQuestion: 'What budget range and payment schedule do you have in mind?',
    satisfiedByKeywords: ['budget', '$', 'usd', 'eur', 'gbp', 'inr', '₹', '£', '€', 'allocated budget'],
    priorityRank: 1,
  },
  {
    key: 'deadline',
    title: 'Exact delivery date',
    whyItMatters: 'Establishes a concrete target launch date and schedule.',
    suggestedQuestion: 'What exact calendar date should the project be completed?',
    satisfiedByKeywords: [
      '2025', '2026', '2027',
      'january', 'february', 'march', 'april', 'may', 'june',
      'july', 'august', 'september', 'october', 'november', 'december',
    ],
    priorityRank: 3,
  },
  {
    key: 'purpose',
    title: 'Project purpose',
    whyItMatters: 'Clarifies the primary business goal (leads, sales, or information).',
    suggestedQuestion: 'What is the main goal you want this project to achieve?',
    satisfiedByKeywords: [
      'goal', 'purpose', 'objective', 'increase sales', 'generate leads',
      'showcase', 'display', 'request appointments', 'book appointments',
      'place orders', 'order online', 'sell products',
    ],
    priorityRank: 6,
  },
  {
    key: 'approver',
    title: 'Approval process',
    whyItMatters: 'Identifies who signs off deliverables at each milestone.',
    suggestedQuestion: 'Who will review and approve the work at each stage?',
    satisfiedByKeywords: ['approve', 'approver', 'sign-off', 'sign off'],
    priorityRank: 7,
  },
  {
    key: 'revision_rounds',
    title: 'Revision rounds',
    whyItMatters: 'Prevents unbounded scope creep during feedback cycles.',
    suggestedQuestion: 'How many revision rounds should be included in the scope?',
    satisfiedByKeywords: ['revision', 'revisions', 'feedback rounds'],
    priorityRank: 8,
  },
  {
    key: 'definition_of_done',
    title: 'Acceptance criteria',
    whyItMatters: 'Defines what must be working for the project to be considered complete.',
    suggestedQuestion: 'What specific criteria must be met for you to consider the project complete?',
    satisfiedByKeywords: ['definition of done', 'acceptance criteria', 'complete when'],
    priorityRank: 9,
  },
];

const WEBSITE_TEMPLATES: MissingTemplate[] = [
  {
    key: 'page_count',
    title: 'Number of pages',
    whyItMatters: 'Defines the exact scope and layout effort required.',
    suggestedQuestion: 'How many pages does the website need, and what should each page be called?',
    satisfiedByKeywords: ['page', 'pages', 'home', 'menu', 'about', 'contact', 'gallery', 'services'],
    priorityRank: 4,
  },
  {
    key: 'content_ownership',
    title: 'Content responsibility',
    whyItMatters: 'Clarifies who will write and supply the page text.',
    suggestedQuestion: 'Will you provide the written page copy, or should I create it?',
    satisfiedByKeywords: ['copy', 'written content', 'page text', 'i will provide the text'],
    priorityRank: 4,
  },
  {
    key: 'images_media',
    title: 'Images and media',
    whyItMatters: 'Missing or late photos frequently delay website launches.',
    suggestedQuestion: 'Who will provide the photos, logo, and other media, and when will they be ready?',
    satisfiedByKeywords: ['image', 'images', 'photo', 'photos', 'photographs', 'logo', 'media', 'pictures'],
    priorityRank: 5,
  },
  {
    key: 'domain_hosting',
    title: 'Hosting & domain responsibility',
    whyItMatters: 'Clarifies who owns and pays for the domain name and hosting.',
    suggestedQuestion: 'Do you already have a domain name and web hosting, or should I set them up?',
    satisfiedByKeywords: ['domain', 'hosting', 'vercel', 'netlify', 'aws', 'godaddy', 'namecheap', 'cloudflare'],
    priorityRank: 3,
  },
  ...COMMON_TEMPLATES,
];

const ECOMMERCE_TEMPLATES: MissingTemplate[] = [
  ...WEBSITE_TEMPLATES.map((tpl) =>
    tpl.key === 'page_count'
      ? {
          ...tpl,
          suggestedQuestion:
            'Which informational and policy pages (e.g., About Us, Contact, FAQ, Shipping & Returns, Privacy Policy) are required for the e-commerce website?',
        }
      : tpl
  ),
  {
    key: 'payment_requirements',
    title: 'Payment requirements',
    whyItMatters: 'Online ordering requires a chosen payment gateway, currency, and checkout flow.',
    suggestedQuestion: 'Which payment methods or gateways (e.g. Stripe, PayPal, cash on delivery) are required?',
    satisfiedByKeywords: ['stripe', 'paypal', 'razorpay', 'payment', 'credit card', 'cash on delivery', 'checkout'],
    priorityRank: 2,
  },
  {
    key: 'shipping_tax',
    title: 'Shipping & tax rules',
    whyItMatters: 'Delivery zones, pickup options, and tax rules affect checkout logic.',
    suggestedQuestion: 'Do customers pick up orders, or do you need delivery/shipping and tax calculations?',
    satisfiedByKeywords: ['shipping', 'delivery', 'pickup', 'tax', 'vat', 'gst'],
    priorityRank: 5,
  },
];

const MOBILE_TEMPLATES: MissingTemplate[] = [
  {
    key: 'platforms',
    title: 'Target platforms (iOS / Android)',
    whyItMatters: 'Determines whether native, cross-platform, or single-OS development is needed.',
    suggestedQuestion: 'Should the app target iOS, Android, or both?',
    satisfiedByKeywords: ['ios', 'android', 'iphone', 'ipad', 'react native', 'flutter', 'cross-platform'],
    priorityRank: 2,
  },
  {
    key: 'app_store_accounts',
    title: 'App Store & Play Store accounts',
    whyItMatters: 'Store publishing requires developer accounts and review lead time.',
    suggestedQuestion: 'Do you already have Apple Developer and Google Play Console accounts?',
    satisfiedByKeywords: ['app store', 'play store', 'apple developer', 'google play', 'testflight'],
    priorityRank: 4,
  },
  {
    key: 'backend_api',
    title: 'Backend & API requirements',
    whyItMatters: 'Clarifies whether an existing API exists or a new backend must be built.',
    suggestedQuestion: 'Does an existing backend/API exist, or should we build it from scratch?',
    satisfiedByKeywords: ['api', 'backend', 'firebase', 'supabase', 'database', 'server'],
    priorityRank: 3,
  },
  {
    key: 'privacy_requirements',
    title: 'Data privacy & permissions',
    whyItMatters: 'Health, fitness, and personal user data require clear privacy and permission rules.',
    suggestedQuestion: 'What privacy, consent, or data retention requirements apply to user activity data?',
    satisfiedByKeywords: ['privacy', 'gdpr', 'hipaa', 'consent', 'encryption', 'data retention'],
    priorityRank: 4,
  },
  ...COMMON_TEMPLATES,
];

const UIUX_TEMPLATES: MissingTemplate[] = [
  {
    key: 'existing_files',
    title: 'Existing design files & assets',
    whyItMatters: 'Access to current screens and design assets speeds up redesign continuity.',
    suggestedQuestion: 'Can you share the existing app screens, flows, or design files to reference?',
    satisfiedByKeywords: ['existing design file', 'current screens', 'app screenshots', 'design file'],
    priorityRank: 2,
  },
  {
    key: 'handoff_format',
    title: 'Design tool & handoff format',
    whyItMatters: 'Ensures deliverables match what your engineering team expects.',
    suggestedQuestion: 'What developer handoff specifications (tokens, specs, redlines) are expected in Figma?',
    satisfiedByKeywords: ['figma', 'sketch', 'adobe xd', 'handoff', 'design system', 'tokens'],
    priorityRank: 2,
  },
  {
    key: 'brand_guidelines',
    title: 'Brand guidelines & assets',
    whyItMatters: 'Existing logos, fonts, and color palettes anchor visual design.',
    suggestedQuestion: 'Do you have existing brand guidelines, logos, or typography rules beyond brand colours?',
    satisfiedByKeywords: ['brand guidelines', 'logo', 'typography', 'style guide'],
    priorityRank: 3,
  },
  {
    key: 'user_research',
    title: 'User research & usability testing',
    whyItMatters: 'Clarifies whether user interviews or usability testing are part of the redesign scope.',
    suggestedQuestion: 'Are user research, analytics review, or usability testing included in the scope?',
    satisfiedByKeywords: ['user research', 'usability test', 'user testing', 'heatmap', 'interviews'],
    priorityRank: 4,
  },
  {
    key: 'breakpoints',
    title: 'Target devices & screen sizes',
    whyItMatters: 'Defines which viewports (mobile, tablet, desktop) must be designed.',
    suggestedQuestion: 'Which screen sizes or devices should the designs cover?',
    satisfiedByKeywords: ['mobile', 'desktop', 'tablet', 'responsive', 'breakpoint'],
    priorityRank: 4,
  },
  ...COMMON_TEMPLATES,
];

const SOFTWARE_TEMPLATES: MissingTemplate[] = [
  {
    key: 'tech_stack',
    title: 'Technical stack & hosting provider',
    whyItMatters: 'Constraints on language, cloud provider, or existing infrastructure shape architecture.',
    suggestedQuestion: 'Which cloud hosting provider (e.g., AWS, GCP, Azure, DigitalOcean) should be used?',
    satisfiedByKeywords: ['aws', 'gcp', 'azure', 'digitalocean', 'heroku', 'vercel', 'render'],
    priorityRank: 2,
  },
  {
    key: 'auth_roles',
    title: 'Users & access roles',
    whyItMatters: 'Authentication and role-based permissions significantly affect scope.',
    suggestedQuestion: 'Who will use the system and what user roles or permissions are needed?',
    satisfiedByKeywords: ['login', 'auth', 'role', 'admin', 'permission', 'sso', 'oauth', 'staff'],
    priorityRank: 3,
  },
  {
    key: 'backups_audit',
    title: 'Backup strategy & audit logs',
    whyItMatters: 'Inventory and business systems often need automated backups and change tracking.',
    suggestedQuestion: 'Do you require automated database backups and audit logs for stock/user changes?',
    satisfiedByKeywords: ['backup', 'backups', 'audit log', 'audit trail', 'activity log'],
    priorityRank: 4,
  },
  {
    key: 'integrations',
    title: 'Third-party integrations',
    whyItMatters: 'External APIs (payments, CRM, email) affect timeline and reliability.',
    suggestedQuestion: 'Which third-party tools or APIs must this software integrate with?',
    satisfiedByKeywords: ['integrate', 'integration', 'webhook', 'crm', 'stripe', 'slack', 'api'],
    priorityRank: 4,
  },
  ...COMMON_TEMPLATES,
];

const GENERAL_TEMPLATES: MissingTemplate[] = [
  {
    key: 'deliverables',
    title: 'Specific deliverables',
    whyItMatters: 'Defines the concrete outputs expected at the end of the project.',
    suggestedQuestion: 'What exact deliverables should be handed over when the project finishes?',
    satisfiedByKeywords: ['deliverable', 'website', 'app', 'design', 'report', 'system', 'posters', 'certificates', 'registration', 'event-day'],
    priorityRank: 2,
  },
  {
    key: 'responsibilities',
    title: 'Client vs. team responsibilities',
    whyItMatters: 'Prevents delays caused by unclear ownership of assets, venues, or approvals.',
    suggestedQuestion: 'Which materials, approvals, or logistics will you handle versus our team?',
    satisfiedByKeywords: ['i will provide', 'we will provide', 'college will provide', 'we have', 'you will handle'],
    priorityRank: 4,
  },
  ...COMMON_TEMPLATES,
];

const SAAS_TEMPLATES: MissingTemplate[] = [
  {
    key: 'auth_roles',
    title: 'User roles & permissions',
    whyItMatters: 'Defines RBAC access boundaries across workspace owners, admins, and members.',
    suggestedQuestion: 'What user roles (e.g. Owner, Admin, Member, Viewer) and permissions are needed?',
    satisfiedByKeywords: ['role', 'roles', 'rbac', 'permission', 'permissions', 'admin', 'member', 'viewer'],
    priorityRank: 2,
  },
  {
    key: 'auth_sso',
    title: 'Authentication & SSO',
    whyItMatters: 'Enterprise and B2B SaaS products often require OAuth, SSO/SAML, or MFA.',
    suggestedQuestion: 'Which sign-in methods (email/password, Google OAuth, SAML SSO, MFA) must be supported?',
    satisfiedByKeywords: ['sso', 'saml', 'oauth', 'google login', 'magic link', 'authentication', 'login', '2fa', 'mfa'],
    priorityRank: 2,
  },
  {
    key: 'subscription_plans',
    title: 'Subscription plans & pricing tiers',
    whyItMatters: 'Plan tiers, trials, and seat-based vs flat pricing govern billing and feature gating.',
    suggestedQuestion: 'What subscription tiers, free trial rules, or per-seat pricing models are planned?',
    satisfiedByKeywords: ['tier', 'tiers', 'subscription plan', 'pricing plan', 'free trial', 'freemium', 'per seat', 'monthly', 'annual'],
    priorityRank: 2,
  },
  {
    key: 'billing_payment',
    title: 'Billing & payment responsibilities',
    whyItMatters: 'Clarifies payment gateway (Stripe, Paddle), invoicing, and tax handling.',
    suggestedQuestion: 'Which billing provider (e.g. Stripe Billing, Paddle) and invoicing workflow should be used?',
    satisfiedByKeywords: ['stripe', 'paddle', 'chargebee', 'billing', 'invoice', 'invoicing', 'payment gateway'],
    priorityRank: 2,
  },
  {
    key: 'multi_tenancy',
    title: 'Multi-tenancy & workspace isolation',
    whyItMatters: 'Determines how customer organizations and data are isolated in the database.',
    suggestedQuestion: 'Should each customer organization have an isolated workspace/tenant with team invites?',
    satisfiedByKeywords: ['multi-tenant', 'multi tenant', 'tenancy', 'tenant', 'workspace', 'workspaces', 'organization', 'organizations'],
    priorityRank: 3,
  },
  {
    key: 'security_access',
    title: 'Security & access control',
    whyItMatters: 'Clarifies encryption, audit logging, and compliance expectations early.',
    suggestedQuestion: 'Are specific security controls (audit logs, encryption, SOC2, IP allowlists) required for launch?',
    satisfiedByKeywords: ['security', 'soc2', 'encryption', 'audit log', 'audit trail', 'ip allowlist', 'access control'],
    priorityRank: 3,
  },
  {
    key: 'admin_dashboard',
    title: 'Admin dashboard & tenant management',
    whyItMatters: 'Internal operations often require a super-admin view for support and billing.',
    suggestedQuestion: 'Do you need an internal super-admin dashboard to manage tenants, plans, and usage?',
    satisfiedByKeywords: ['admin dashboard', 'admin panel', 'super admin', 'super-admin', 'backoffice', 'tenant management'],
    priorityRank: 4,
  },
  {
    key: 'integrations',
    title: 'Third-party integrations & webhooks',
    whyItMatters: 'External APIs, webhooks, and CRM sync affect architecture and timeline.',
    suggestedQuestion: 'Which third-party integrations or webhooks (e.g. Slack, Zapier, CRM) are needed in v1?',
    satisfiedByKeywords: ['integrate', 'integration', 'integrations', 'webhook', 'webhooks', 'zapier', 'slack', 'crm'],
    priorityRank: 4,
  },
  {
    key: 'usage_limits',
    title: 'Usage limits & quotas',
    whyItMatters: 'Optional unless metered billing or API rate limits are enforced per plan.',
    suggestedQuestion: 'Should plans enforce usage quotas (API calls, storage, or seat limits)?',
    satisfiedByKeywords: ['quota', 'quotas', 'usage limit', 'rate limit', 'storage limit', 'seat limit'],
    priorityRank: 6,
  },
  {
    key: 'data_retention',
    title: 'Data retention & export policy',
    whyItMatters: 'Defines how long deleted or canceled tenant data is retained and exported.',
    suggestedQuestion: 'What data retention, account deletion, and CSV/JSON export rules are required?',
    satisfiedByKeywords: ['retention', 'gdpr', 'data export', 'delete account', 'archive', 'backup', 'backups'],
    priorityRank: 6,
  },
  {
    key: 'availability_uptime',
    title: 'Availability & uptime expectations',
    whyItMatters: 'Determines redundancy, monitoring, and SLA commitments.',
    suggestedQuestion: 'Do you have specific uptime SLA or high-availability targets (e.g. 99.9%)?',
    satisfiedByKeywords: ['uptime', 'sla', 'availability', '99.9', 'failover', 'high availability'],
    priorityRank: 7,
  },
  ...COMMON_TEMPLATES,
];

const BRANDING_TEMPLATES: MissingTemplate[] = [
  {
    key: 'purpose',
    title: 'Brand purpose & positioning',
    whyItMatters: 'Anchors visual identity decisions in the brand’s market positioning and values.',
    suggestedQuestion: 'What is the core brand positioning, mission, or story this identity should communicate?',
    satisfiedByKeywords: ['positioning', 'purpose', 'brand story', 'values', 'mission', 'vision', 'rebrand'],
    priorityRank: 2,
  },
  {
    key: 'target_audience',
    title: 'Target audience',
    whyItMatters: 'Visual tone, typography, and colour choices depend on who the brand speaks to.',
    suggestedQuestion: 'Who is the primary target audience or customer segment for this brand?',
    satisfiedByKeywords: ['audience', 'target customer', 'customers', 'demographics', 'b2b', 'b2c', 'buyers', 'gen z', 'enterprise'],
    priorityRank: 2,
  },
  {
    key: 'logo_deliverables',
    title: 'Logo deliverables & variations',
    whyItMatters: 'Clarifies whether primary, secondary, monochrome, and icon/favicon marks are included.',
    suggestedQuestion: 'Which logo variations (primary, stacked, icon mark, monochrome) are required?',
    satisfiedByKeywords: ['logo', 'wordmark', 'logomark', 'monogram', 'primary logo', 'secondary logo', 'logo variations'],
    priorityRank: 2,
  },
  {
    key: 'color_palette',
    title: 'Colour palette',
    whyItMatters: 'Defines primary, secondary, and accessible contrast colour specifications.',
    suggestedQuestion: 'Do you have existing brand colours to keep, or should we create a full colour palette?',
    satisfiedByKeywords: ['color', 'colour', 'palette', 'hex', 'brand colors', 'brand colours', 'swatches'],
    priorityRank: 3,
  },
  {
    key: 'typography',
    title: 'Typography & font licensing',
    whyItMatters: 'Font pairing and commercial/web font licensing budgets affect delivery.',
    suggestedQuestion: 'Should we select free/open-source fonts or do you have a budget for licensed typefaces?',
    satisfiedByKeywords: ['typography', 'font', 'fonts', 'typeface', 'typefaces'],
    priorityRank: 3,
  },
  {
    key: 'brand_guidelines',
    title: 'Brand guidelines document',
    whyItMatters: 'Ensures consistent usage rules across internal teams and future vendors.',
    suggestedQuestion: 'Do you need a formal brand guidelines book covering logo spacing, tone, and misuse rules?',
    satisfiedByKeywords: ['brand guide', 'brand book', 'style guide', 'guidelines', 'brand manual'],
    priorityRank: 3,
  },
  {
    key: 'usage_rights',
    title: 'Usage rights & IP ownership',
    whyItMatters: 'Clarifies commercial rights transfer and trademark-readiness expectations.',
    suggestedQuestion: 'Are full commercial IP rights transferred upon final payment, and is trademark filing planned?',
    satisfiedByKeywords: ['copyright', 'ownership', 'ip', 'usage rights', 'commercial rights', 'trademark', 'licensing'],
    priorityRank: 3,
  },
  {
    key: 'social_media_assets',
    title: 'Social media & collateral assets',
    whyItMatters: 'Defines whether social templates, business cards, or packaging are in scope.',
    suggestedQuestion: 'Which brand collateral (social media templates, stationery, packaging) should be included?',
    satisfiedByKeywords: ['social media', 'instagram', 'linkedin', 'business card', 'stationery', 'packaging', 'collateral'],
    priorityRank: 4,
  },
  {
    key: 'print_digital_formats',
    title: 'Print & digital formats',
    whyItMatters: 'Print requires CMYK/vector readiness while digital uses RGB/SVG exports.',
    suggestedQuestion: 'Will the brand assets be used for print (CMYK), digital (RGB/web), or both?',
    satisfiedByKeywords: ['print', 'digital', 'cmyk', 'rgb', 'merch', 'signage'],
    priorityRank: 4,
  },
  {
    key: 'final_source_files',
    title: 'Final source files & formats',
    whyItMatters: 'Prevents handoff disputes over editable Illustrator/Figma/SVG deliverables.',
    suggestedQuestion: 'Which final file formats (SVG, AI, EPS, PDF, Figma) do you expect at handoff?',
    satisfiedByKeywords: ['svg', 'eps', 'ai', 'figma', 'pdf', 'png', 'vector', 'source file', 'source files'],
    priorityRank: 4,
  },
  ...COMMON_TEMPLATES.filter((t) => t.key !== 'purpose'),
];

const TEMPLATE_MAP: Record<ProjectType, MissingTemplate[]> = {
  website: WEBSITE_TEMPLATES,
  ecommerce: ECOMMERCE_TEMPLATES,
  mobile: MOBILE_TEMPLATES,
  saas: SAAS_TEMPLATES,
  branding: BRANDING_TEMPLATES,
  uiux: UIUX_TEMPLATES,
  software: SOFTWARE_TEMPLATES,
  general: GENERAL_TEMPLATES,
};

const SLOT_PRIORITY: Record<string, number> = {
  budget: 1,
  payment_requirements: 2,
  platforms: 2,
  handoff_format: 2,
  tech_stack: 2,
  deliverables: 2,
  domain_hosting: 3,
  deadline: 3,
  backend_api: 3,
  brand_guidelines: 3,
  auth_roles: 3,
  content_ownership: 4,
  images_media: 4,
  page_count: 4,
  app_store_accounts: 4,
  breakpoints: 4,
  integrations: 4,
  responsibilities: 4,
  subscription_plans: 2,
  billing_payment: 2,
  auth_sso: 2,
  multi_tenancy: 3,
  security_access: 3,
  admin_dashboard: 4,
  usage_limits: 6,
  data_retention: 6,
  availability_uptime: 7,
  target_audience: 2,
  logo_deliverables: 2,
  color_palette: 3,
  typography: 3,
  usage_rights: 3,
  social_media_assets: 4,
  print_digital_formats: 4,
  final_source_files: 4,
  shipping_tax: 5,
  purpose: 6,
  approver: 7,
  revision_rounds: 8,
  definition_of_done: 9,
};

function makeId(): string {
  return `miss-${crypto.randomUUID().slice(0, 8)}`;
}

/**
 * MissingDetector identifies unresolved project decisions using configurable
 * per-category templates, canonical slot deduplication, deadline consolidation,
 * and priority ranking.
 */
export class MissingDetector {
  /**
   * Maps an arbitrary AI or template title/key into a canonical slot ID so
   * semantically identical items (e.g. "Hosting and Domain Setup" and
   * "Hosting & domain responsibility") are merged into a single Missing item.
   */
  static inferCanonicalSlot(title: string, explicitKey?: string): string {
    const t = `${title} ${explicitKey ?? ''}`.toLowerCase();

    if (/\b(hosting|domain|hosting_domain|domain_hosting)\b/.test(t)) return 'domainHosting';
    if (/\b(budget|cost|price\s*range|financial)\b/.test(t)) return 'budget';
    if (/\b(deadline|delivery\s+date|launch\s+date|timeline)\b/.test(t)) return 'deadline';
    if (/\b(purpose|objective|business\s+goal)\b/.test(t)) return 'purpose';
    if (/\b(approv|sign-?off|approver)\b/.test(t)) return 'approvalProcess';
    if (/\b(revision)\b/.test(t) && /\b(acceptance|definition\s+of\s+done)\b/.test(t)) {
      return 'umbrella_revision_acceptance';
    }
    if (/\b(revision|revisions|revision_rounds)\b/.test(t)) return 'revisionPolicy';
    if (/\b(acceptance|definition\s+of\s+done|definition_of_done)\b/.test(t)) {
      return 'definitionOfDone';
    }
    if (/\b(payment|gateway|checkout|payment_gateway|payment_requirements)\b/.test(t)) {
      return 'paymentMethod';
    }
    if (/\b(notification|order\s+updates?|delivery\s+channel|sms|whatsapp)\b/.test(t)) {
      return 'notificationChannel';
    }
    if (/\b(content|copy|text)\b/.test(t) && /\b(photo|image|media)\b/.test(t)) {
      return 'content_and_media';
    }
    if (/\b(content|copy|written|content_ownership)\b/.test(t)) return 'contentResponsibility';
    if (/\b(color|colour|palette|hex)\b/.test(t)) return 'colorPalette';
    if (/\b(typography|font|fonts|typeface)\b/.test(t)) return 'typography';
    if (/\b(logo\s+deliverable|logo\s+variation|logomark|wordmark)\b/.test(t)) return 'logoDeliverables';
    if (/\b(target\s+audience|audience)\b/.test(t)) return 'targetAudience';
    if (/\b(usage\s+rights|ip\s+ownership|copyright|trademark)\b/.test(t)) return 'usageRights';
    if (/\b(source\s+files|vector|svg|eps)\b/.test(t)) return 'finalSourceFiles';
    if (/\b(print|digital\s+format|cmyk)\b/.test(t)) return 'printDigitalFormats';
    if (/\b(social\s+media\s+asset|collateral)\b/.test(t)) return 'socialMediaAssets';
    if (/\b(multi-?tenan|workspace\s+isolation)\b/.test(t)) return 'multiTenancy';
    if (/\b(subscription|pricing\s+tier|plan\s+tier)\b/.test(t)) return 'subscriptionPlans';
    if (/\b(sso|saml|oauth|authentication)\b/.test(t)) return 'authSso';
    if (/\b(usage\s+limit|quota|rate\s+limit)\b/.test(t)) return 'usageLimits';
    if (/\b(data\s+retention|export\s+policy)\b/.test(t)) return 'dataRetention';
    if (/\b(uptime|availability|sla)\b/.test(t)) return 'availabilityUptime';
    if (/\b(photo|image|media|logo|images_media)\b/.test(t)) return 'imagesMedia';
    if (/\b(page_count|number of pages)\b/.test(t)) return 'pageCount';

    if (explicitKey) return explicitKey;
    return title.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  }

  /**
   * Infers a more specific template set when projectType is 'website' or 'general'
   * if strong domain signals are present (e.g. online ordering -> ecommerce).
   */
  static resolveEffectiveCategory(originalRequest: string, projectType: ProjectType): ProjectType {
    const lower = originalRequest.toLowerCase();
    if (projectType === 'website') {
      if (/\b(order\s+online|online\s+order|e-?commerce|checkout|shopping\s+cart|sell\s+products)\b/i.test(lower)) {
        return 'ecommerce';
      }
      return 'website';
    }
    if (projectType === 'general') {
      if (/\b(saas|multi-?tenant|subscription\s+platform|b2b\s+platform)\b/i.test(lower)) return 'saas';
      if (/\b(brand\s+identity|rebrand|logo\s+design|brand\s+guidelines|visual\s+identity)\b/i.test(lower)) return 'branding';
      if (/\b(ios|android|mobile\s+app)\b/i.test(lower)) return 'mobile';
      if (/\b(figma|wireframe|ui\/ux|prototype)\b/i.test(lower)) return 'uiux';
      if (/\b(e-?commerce|online\s+store|checkout)\b/i.test(lower)) return 'ecommerce';
      if (/\b(website|landing\s+page|web\s+page)\b/i.test(lower)) return 'website';
    }
    return projectType;
  }

  static detect(
    originalRequest: string,
    projectType: ProjectType,
    confirmed: ConfirmedRequirement[],
    unclear: UnclearRequirement[],
    aiMissing: Array<{
      title: string;
      whyItMatters: string;
      suggestedQuestion: string;
      templateKey?: string;
    }> = [],
    pendingDecisions: PendingDecisionItem[] = []
  ): MissingRequirement[] {
    const effectiveCategory = this.resolveEffectiveCategory(originalRequest, projectType);
    const templates = TEMPLATE_MAP[effectiveCategory] ?? GENERAL_TEMPLATES;
    const lowerRequest = originalRequest.toLowerCase();
    const isDesignOnly =
      (effectiveCategory === 'uiux' || effectiveCategory === 'branding') &&
      !/\b(develop|build\s+the\s+backend|deploy|hosting|domain|code|database|server|website|web\s+app|mobile\s+app)\b/i.test(
        lowerRequest
      );

    // Build O(k) lookup sets of already-covered canonical slots
    const coveredSlots = new Set<string>();
    const coveredTextParts: string[] = [lowerRequest];
    let clearFeatureCount = 0;

    if (isDesignOnly) {
      coveredSlots.add('domainHosting');
      coveredSlots.add('backend_api');
      coveredSlots.add('tech_stack');
      coveredSlots.add('backups_audit');
    }

    for (const pd of pendingDecisions) {
      if (pd.decisionKey) coveredSlots.add(pd.decisionKey);
      coveredSlots.add(this.inferCanonicalSlot(pd.title, pd.decisionKey));
      coveredTextParts.push(pd.title.toLowerCase(), pd.quote.toLowerCase());
    }

    for (const c of confirmed) {
      const slot = this.inferCanonicalSlot(c.title, c.templateKey);
      // Confirming a payment method preference (e.g. UPI/cards) does not resolve the payment gateway decision
      if (slot !== 'paymentMethod' || c.templateKey === 'payment_gateway') {
        if (c.templateKey) coveredSlots.add(c.templateKey);
        coveredSlots.add(slot);
      }
      if (c.category === 'deliverable' || c.category === 'functionality') {
        clearFeatureCount++;
      }
      coveredTextParts.push(c.title.toLowerCase(), c.description.toLowerCase());
    }

    for (const u of unclear) {
      if (u.templateKey) coveredSlots.add(this.inferCanonicalSlot(u.title, u.templateKey));
      // Consolidate vague deadlines: if an Unclear relative deadline exists, do not also emit Missing deadline
      if (u.reasonCode === 'RELATIVE_DEADLINE') {
        coveredSlots.add('deadline');
      }
      if (u.reasonCode === 'AMBIGUOUS_FUNCTIONALITY' && /\bpayment\b/i.test(u.title)) {
        coveredSlots.add('paymentMethod');
      }
      coveredSlots.add(this.inferCanonicalSlot(u.title, u.templateKey));
      coveredTextParts.push(u.title.toLowerCase());
    }

    // If the request already states >=2 clear deliverables/features, project purpose is not missing
    if (clearFeatureCount >= 2) {
      coveredSlots.add('purpose');
    }

    const combinedText = coveredTextParts.join(' ');
    const results: Array<{ item: MissingRequirement; rank: number }> = [];
    const seenSlots = new Set<string>();

    // 1. Add AI-detected missing items first, deduplicating by canonical slot
    for (const raw of aiMissing) {
      const slot = this.inferCanonicalSlot(raw.title, raw.templateKey);
      // Skip umbrella "Revision Rounds and Acceptance Criteria" so separate canonical decisions remain distinct
      if (slot === 'umbrella_revision_acceptance') continue;
      if (!slot || seenSlots.has(slot) || coveredSlots.has(slot)) continue;

      seenSlots.add(slot);
      // If AI combined content & media into one item, mark both sub-slots covered
      if (slot === 'content_and_media') {
        seenSlots.add('contentResponsibility');
        seenSlots.add('imagesMedia');
      }

      results.push({
        item: {
          id: makeId(),
          title: raw.title,
          quote: NOT_MENTIONED,
          whyItMatters: raw.whyItMatters,
          suggestedQuestion: raw.suggestedQuestion,
          status: 'MISSING',
          templateKey: slot,
        },
        rank: SLOT_PRIORITY[slot] ?? 5,
      });
    }

    // 2. Supplement with configurable category templates if canonical slot is not covered
    for (const tpl of templates) {
      const canonicalTplKey = this.inferCanonicalSlot(tpl.title, tpl.key);
      if (coveredSlots.has(canonicalTplKey) || seenSlots.has(canonicalTplKey)) continue;

      // Avoid false positives when information was supplied with different wording
      const isSatisfied = tpl.satisfiedByKeywords.some((kw) => combinedText.includes(kw));
      if (isSatisfied) continue;

      seenSlots.add(canonicalTplKey);
      results.push({
        item: {
          id: makeId(),
          title: tpl.title,
          quote: NOT_MENTIONED,
          whyItMatters: tpl.whyItMatters,
          suggestedQuestion: tpl.suggestedQuestion,
          status: 'MISSING',
          templateKey: canonicalTplKey,
        },
        rank: tpl.priorityRank,
      });
    }

    // If order updates are requested without specifying Email/SMS/WhatsApp/In-app, track notificationChannel
    const mentionsOrderUpdates = /\border\s+updates?\b|\bupdates?\s+about\s+(?:their\s+)?orders?\b/i.test(
      lowerRequest
    );
    const mentionsChannel = /\b(email|sms|whatsapp|in-app|push\s+notification)\b/i.test(lowerRequest);
    if (mentionsOrderUpdates && !mentionsChannel && !coveredSlots.has('notificationChannel') && !seenSlots.has('notificationChannel')) {
      seenSlots.add('notificationChannel');
      results.push({
        item: {
          id: makeId(),
          title: 'Order notification delivery channel',
          quote: NOT_MENTIONED,
          whyItMatters: 'Clarifies whether order updates should be sent via Email, SMS, WhatsApp, or In-app.',
          suggestedQuestion: 'Through which channels (Email, SMS, WhatsApp, or In-app) should customers receive order updates?',
          status: 'MISSING',
          templateKey: 'notificationChannel',
        },
        rank: 4,
      });
    }

    // Rank missing decisions by actual project impact
    results.sort((a, b) => a.rank - b.rank);
    return results.map((r) => r.item);
  }
}
