import { describe, expect, it, beforeEach } from 'vitest';
import {
  CATEGORY_SAMPLES,
  getCategorySample,
} from '../../../client/src/constants/sampleRequests';
import {
  MAX_REQUEST_CHARS,
  useAnalysisStore,
} from '../../../client/src/store/useAnalysisStore';
import type { ProjectType } from '../../../client/src/types/analysis';

const ALL_CATEGORIES: ProjectType[] = [
  'website',
  'mobile',
  'ecommerce',
  'saas',
  'branding',
  'uiux',
  'software',
  'general',
];

const EXPECTED_LABELS: Record<ProjectType, string> = {
  website: 'New here? Fill in the bakery website sample',
  mobile: 'New here? Fill in the mobile app sample',
  ecommerce: 'New here? Fill in the e-commerce sample',
  saas: 'New here? Fill in the SaaS sample',
  branding: 'New here? Fill in the branding sample',
  uiux: 'New here? Fill in the UI/UX design sample',
  software: 'New here? Fill in the software development sample',
  general: 'New here? Fill in the general project sample',
};

describe('category-specific sample requests', () => {
  beforeEach(() => {
    useAnalysisStore.setState({
      draftRequest: '',
      projectType: 'website',
      error: null,
      isAnalyzing: false,
    });
  });

  it('defines a valid sample under MAX_REQUEST_CHARS for all 8 categories', () => {
    expect(Object.keys(CATEGORY_SAMPLES).sort()).toEqual([...ALL_CATEGORIES].sort());

    for (const category of ALL_CATEGORIES) {
      const sample = getCategorySample(category);
      expect(sample.label).toBe(EXPECTED_LABELS[category]);
      expect(sample.ariaLabel.length).toBeGreaterThan(0);
      expect(sample.text.trim().length).toBeGreaterThan(50);
      expect(sample.text.length).toBeLessThanOrEqual(MAX_REQUEST_CHARS);
    }
  });

  it('updates the resolved sample label when switching categories without overwriting user input', () => {
    const customUserText = 'Custom client notes that must not be overwritten.';
    const store = useAnalysisStore.getState();
    store.setDraftRequest(customUserText);

    store.setProjectType('saas');
    expect(useAnalysisStore.getState().projectType).toBe('saas');
    expect(getCategorySample(useAnalysisStore.getState().projectType).label).toBe(
      'New here? Fill in the SaaS sample'
    );
    expect(useAnalysisStore.getState().draftRequest).toBe(customUserText);

    store.setProjectType('branding');
    expect(useAnalysisStore.getState().projectType).toBe('branding');
    expect(getCategorySample(useAnalysisStore.getState().projectType).label).toBe(
      'New here? Fill in the branding sample'
    );
    expect(useAnalysisStore.getState().draftRequest).toBe(customUserText);
  });

  it('inserts the matching category sample, updates character count, and does not auto-analyze', () => {
    for (const category of ALL_CATEGORIES) {
      const store = useAnalysisStore.getState();
      store.setProjectType(category);
      store.insertCategorySample(category);

      const state = useAnalysisStore.getState();
      const expected = getCategorySample(category);
      expect(state.draftRequest).toBe(expected.text);
      expect(state.draftRequest.length).toBe(expected.text.length);
      expect(state.projectType).toBe(category);
      expect(state.isAnalyzing).toBe(false);
      expect(state.error).toBeNull();
    }
  });

  it('preserves insertBakerySample for the website bakery sample', () => {
    const store = useAnalysisStore.getState();
    store.setProjectType('saas');
    store.insertBakerySample();

    const state = useAnalysisStore.getState();
    expect(state.projectType).toBe('website');
    expect(state.draftRequest).toBe(CATEGORY_SAMPLES.website.text);
  });
});
