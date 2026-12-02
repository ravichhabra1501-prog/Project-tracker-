import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Router, type NextFunction, type Response } from 'express';
import multer from 'multer';
import { desc, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { documents, projectMilestones } from '../db/schema.ts';
import { requireAuth, type AuthRequest } from '../middleware/auth.ts';
import { getProjectAccessContext } from '../lib/project-access.ts';
import { logAudit, notifyUsers } from '../db/audit.ts';

const router = Router();

const UPLOADS_ROOT = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.zip',
  '.png',
  '.jpg',
  '.jpeg',
  '.txt',
  '.md',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOADS_ROOT, { recursive: true });
    cb(null, UPLOADS_ROOT);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '';
    cb(null, `${crypto.randomUUID()}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB limit
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(
        new Error(
          'Unsupported file type. Allowed: PDF, DOCX, PPTX, XLSX, ZIP, PNG, JPG, TXT, MD.'
        )
      );
      return;
    }
    cb(null, true);
  },
});

interface MilestoneUploadRequest extends AuthRequest {
  milestoneRecord?: typeof projectMilestones.$inferSelect;
  projectAccess?: NonNullable<Awaited<ReturnType<typeof getProjectAccessContext>>>;
}

const authorizeMilestoneUpload = async (
  req: MilestoneUploadRequest,
  res: Response,
  next: NextFunction
) => {
  try {
    const milestoneId = Number(req.params.milestoneId);
    if (!Number.isInteger(milestoneId) || milestoneId <= 0) {
      return res.status(400).json({ error: 'Invalid milestone ID.' });
    }

    const rows = await db
      .select()
      .from(projectMilestones)
      .where(eq(projectMilestones.id, milestoneId))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Milestone not found.' });
    }

    const ctx = await getProjectAccessContext(rows[0].projectId, req.dbUser!);
    if (!ctx || !ctx.canView) {
      return res.status(403).json({
        error: 'Forbidden: Only team members, assigned supervisor, or admins can upload to this milestone.',
      });
    }

    req.milestoneRecord = rows[0];
    req.projectAccess = ctx;
    next();
  } catch (error) {
    console.error('Error authorizing milestone upload:', error);
    res.status(500).json({ error: 'Failed to authorize upload' });
  }
};

router.post(
  '/milestone/:milestoneId',
  requireAuth,
  authorizeMilestoneUpload,
  (req: MilestoneUploadRequest, res: Response) => {
    upload.single('file')(req, res, async (err) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'File upload failed.' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'Please select a file to upload.' });
      }

      try {
        const milestone = req.milestoneRecord!;
        const ctx = req.projectAccess!;
        const user = req.dbUser!;
        const notes =
          typeof req.body.notes === 'string' ? req.body.notes.trim() : '';

        const existingVersions = await db
          .select({ versionNumber: documents.versionNumber })
          .from(documents)
          .where(eq(documents.milestoneId, milestone.id))
          .orderBy(desc(documents.versionNumber))
          .limit(1);

        const nextVersion =
          existingVersions.length > 0 ? existingVersions[0].versionNumber + 1 : 1;

        const [doc] = await db
          .insert(documents)
          .values({
            projectId: milestone.projectId,
            milestoneId: milestone.id,
            uploadedById: user.id,
            originalName: req.file.originalname,
            storedName: req.file.filename,
            mimeType: req.file.mimetype || 'application/octet-stream',
            sizeBytes: req.file.size,
            versionNumber: nextVersion,
            notes: notes || null,
          })
          .returning();

        // Automatically move pending / in_progress / revision_requested milestones to submitted on student upload
        if (
          ctx.isMember &&
          ['pending', 'in_progress', 'revision_requested'].includes(milestone.status)
        ) {
          await db
            .update(projectMilestones)
            .set({ status: 'submitted' })
            .where(eq(projectMilestones.id, milestone.id));
        }

        if (ctx.project.supervisorId && ctx.isMember) {
          await notifyUsers({
            userIds: [ctx.project.supervisorId],
            title: `Document Uploaded (v${nextVersion})`,
            message: `${user.name} uploaded ${req.file.originalname} for "${milestone.name}".`,
            category: 'document',
            projectId: milestone.projectId,
          });
        }

        await logAudit({
          actor: user,
          action: 'DOCUMENT_UPLOADED',
          entityType: 'document',
          entityId: doc.id,
          summary: `Uploaded "${doc.originalName}" (v${nextVersion}) to milestone "${milestone.name}".`,
        });

        res.status(201).json({ document: doc });
      } catch (dbErr) {
        console.error('Database error saving document record:', dbErr);
        res.status(500).json({ error: 'Failed to save uploaded document metadata' });
      }
    });
  }
);

router.get('/:id/download', requireAuth, async (req: AuthRequest, res) => {
  try {
    const docId = Number(req.params.id);
    if (!Number.isInteger(docId) || docId <= 0) {
      return res.status(400).json({ error: 'Invalid document ID.' });
    }

    const rows = await db
      .select()
      .from(documents)
      .where(eq(documents.id, docId))
      .limit(1);

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Document not found.' });
    }
    const doc = rows[0];

    const ctx = await getProjectAccessContext(doc.projectId, req.dbUser!);
    if (!ctx || !ctx.canView) {
      return res.status(403).json({
        error: 'Forbidden: Document access is restricted to the team, assigned supervisor, and administrators.',
      });
    }

    const safeBase = path.basename(doc.storedName);
    const resolvedPath = path.resolve(UPLOADS_ROOT, safeBase);
    if (!resolvedPath.startsWith(UPLOADS_ROOT + path.sep)) {
      return res.status(403).json({ error: 'Forbidden: Invalid document storage path.' });
    }
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: 'Document binary not found on disk.' });
    }

    res.download(resolvedPath, doc.originalName);
  } catch (error) {
    console.error('Error downloading document:', error);
    res.status(500).json({ error: 'Failed to download document' });
  }
});

export default router;
