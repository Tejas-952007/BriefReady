import { Router } from 'express';
import { AnalysisController } from '../controllers/analysisController.js';
import { aiRateLimiter, publicShareRateLimiter } from '../middleware/rateLimiter.js';

const router = Router();

// Public client review routes MUST precede /:id
router.get('/share/:token', publicShareRateLimiter, AnalysisController.getPublicReview);
router.post('/share/:token/respond', publicShareRateLimiter, AnalysisController.submitPublicResponse);

router.post('/', aiRateLimiter, AnalysisController.create);
router.get('/:id', AnalysisController.getById);
router.patch('/:id', AnalysisController.update);
router.post('/:id/brief/restore', AnalysisController.restoreBriefVersion);
router.delete('/:id', AnalysisController.remove);
router.post('/:id/reanalyze', aiRateLimiter, AnalysisController.reanalyze);

router.post('/:id/share', AnalysisController.createShareLink);
router.delete('/:id/share', AnalysisController.revokeShareLink);
router.post('/:id/responses/:responseId/accept', AnalysisController.acceptClientResponse);
router.post('/:id/responses/:responseId/reject', AnalysisController.rejectClientResponse);
router.post('/:id/responses/:responseId/clarify', AnalysisController.requestClarification);

router.patch('/:id/requirements/:requirementId', AnalysisController.updateRequirement);
router.delete('/:id/requirements/:requirementId', AnalysisController.deleteRequirement);

router.post('/:id/checklist', AnalysisController.createChecklistItem);
router.patch('/:id/checklist/:itemId', AnalysisController.updateChecklistItem);
router.delete('/:id/checklist/:itemId', AnalysisController.deleteChecklistItem);

router.post('/:id/questions', AnalysisController.createQuestion);
router.patch('/:id/questions/:questionId', AnalysisController.updateQuestion);
router.delete('/:id/questions/:questionId', AnalysisController.deleteQuestion);

export default router;
