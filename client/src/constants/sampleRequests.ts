import type { ProjectType } from '../types/analysis';

export interface CategorySample {
  label: string;
  ariaLabel: string;
  text: string;
}

export const CATEGORY_SAMPLES: Record<ProjectType, CategorySample> = {
  website: {
    label: 'New here? Fill in the bakery website sample',
    ariaLabel: 'Fill in the bakery website sample',
    text: 'I need a 5-page website for my bakery: Home, Menu, About, Contact and Gallery. People should be able to order cakes online. I will send the photos next week. Please make it simple and modern, and finish before 26 January.',
  },
  mobile: {
    label: 'New here? Fill in the mobile app sample',
    ariaLabel: 'Fill in the mobile app sample',
    text: "I want to build a fitness tracking mobile app for Android and iOS. Users should be able to create accounts, track daily workouts, monitor calories and view their progress. I also want push notifications for workout reminders. I haven't decided whether users should be able to connect their wearable devices. Please provide a simple, modern interface and complete the first version within 3 months.",
  },
  ecommerce: {
    label: 'New here? Fill in the e-commerce sample',
    ariaLabel: 'Fill in the e-commerce sample',
    text: "I need an online clothing store where customers can browse products, filter by size and color, add items to their cart and place orders. I need payment integration, order tracking and an admin panel to manage products and inventory. I will provide product photographs and descriptions. I haven't decided whether cash on delivery should be supported. The website should work well on mobile and desktop.",
  },
  saas: {
    label: 'New here? Fill in the SaaS sample',
    ariaLabel: 'Fill in the SaaS sample',
    text: "I want to build a SaaS project management platform for small businesses. Users should be able to create workspaces, invite team members, assign tasks and track project progress. I need subscription plans and recurring billing. Admins should be able to manage users and subscriptions. I'm not sure whether we need separate workspaces for different client organizations or a single shared workspace. Security and role-based permissions are important.",
  },
  branding: {
    label: 'New here? Fill in the branding sample',
    ariaLabel: 'Fill in the branding sample',
    text: 'I am launching an organic skincare brand called PureLeaf. I need a logo, brand color palette, typography selection and a complete brand identity guideline. The brand should feel natural, premium and environmentally friendly. I also need packaging design and social media templates. I will provide the product details and brand inspiration. Please clarify whether the final deliverables will include editable source files and commercial usage rights.',
  },
  uiux: {
    label: 'New here? Fill in the UI/UX design sample',
    ariaLabel: 'Fill in the UI/UX design sample',
    text: 'I need a UI/UX redesign for my existing banking application. The main screens should include login, dashboard, account balance, transaction history and money transfers. The current application is difficult to navigate, so I want a cleaner and more accessible experience. I need wireframes and high-fidelity Figma designs. I will provide the existing application screenshots. Please include a clickable prototype, and let me know whether usability testing is included.',
  },
  software: {
    label: 'New here? Fill in the software development sample',
    ariaLabel: 'Fill in the software development sample',
    text: "I need a desktop inventory management system for a small warehouse. Staff should be able to add products, update stock quantities, record incoming and outgoing inventory and generate reports. Managers should have access to all records, while regular staff should only be able to update stock. I also need database backup functionality. I haven't decided whether barcode scanning should be included in the first version. The application should be reliable and easy to use.",
  },
  general: {
    label: 'New here? Fill in the general project sample',
    ariaLabel: 'Fill in the general project sample',
    text: "I want to develop a digital platform for my local business to manage customer enquiries, appointments and service requests. Customers should be able to submit enquiries and receive updates. Staff should be able to manage appointments and track requests. I will provide the business information and branding materials. I haven't finalized the budget or exact delivery timeline. Please help identify the requirements and clarify what information is still needed.",
  },
};

export function getCategorySample(projectType: ProjectType): CategorySample {
  return CATEGORY_SAMPLES[projectType] ?? CATEGORY_SAMPLES.website;
}
