import { Router } from 'express';
import { requestPasswordReset, resetPassword } from '../controllers/passwordReset.controller';
import { resetRequestSchema, resetPasswordSchema } from '../validators';
import { register, login, getMe } from '../controllers/auth.controller';
import { validateBody } from '../middlewares/validate.middleware';
import { authenticate } from '../middlewares/auth.middleware';
import { registerSchema, loginSchema } from '../validators';

const router = Router();
router.post('/forgot-password', validateBody(resetRequestSchema), requestPasswordReset);
router.post('/reset-password', validateBody(resetPasswordSchema), resetPassword);

router.post('/register', validateBody(registerSchema), register);
router.post('/login', validateBody(loginSchema), login);
router.get('/me', authenticate, getMe);

export default router;
