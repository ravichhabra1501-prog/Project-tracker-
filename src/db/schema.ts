import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  role: text('role').notNull().default('student'), // 'student' | 'supervisor' | 'admin'
  department: text('department').notNull().default('Computer Science & Engineering'),
  academicId: text('academic_id'),
  passwordHash: text('password_hash'),
  isWorkspaceOwner: boolean('is_workspace_owner').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teams = pgTable('teams', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  cohort: text('cohort').notNull().default('Fall 2026'),
  leaderId: integer('leader_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teamMembers = pgTable('team_members', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id')
    .references(() => teams.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

export const teamInvitations = pgTable('team_invitations', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id')
    .references(() => teams.id, { onDelete: 'cascade' })
    .notNull(),
  invitedEmail: text('invited_email').notNull(),
  invitedById: integer('invited_by_id')
    .references(() => users.id)
    .notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'declined'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const projects = pgTable('projects', {
  id: serial('id').primaryKey(),
  teamId: integer('team_id')
    .references(() => teams.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  supervisorId: integer('supervisor_id').references(() => users.id),
  title: text('title').notNull(),
  domain: text('domain').notNull().default('Software Engineering'),
  abstract: text('abstract').notNull(),
  problemStatement: text('problem_statement').notNull(),
  objectives: text('objectives').notNull(),
  methodology: text('methodology').notNull(),
  proposalStatus: text('proposal_status').notNull().default('draft'), // 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected'
  proposalVersion: integer('proposal_version').notNull().default(1),
  reviewNotes: text('review_notes'),
  submittedAt: timestamp('submitted_at'),
  approvedAt: timestamp('approved_at'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const proposalRevisions = pgTable('proposal_revisions', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  version: integer('version').notNull(),
  title: text('title').notNull(),
  abstract: text('abstract').notNull(),
  statusAtEvent: text('status_at_event').notNull(),
  reviewNotes: text('review_notes'),
  actorId: integer('actor_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const milestoneTemplates = pgTable('milestone_templates', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  orderIndex: integer('order_index').notNull(),
  defaultDueDays: integer('default_due_days').notNull().default(14),
  isCore: boolean('is_core').notNull().default(true),
});

export const projectMilestones = pgTable('project_milestones', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  templateId: integer('template_id').references(() => milestoneTemplates.id, {
    onDelete: 'set null',
  }),
  name: text('name').notNull(),
  description: text('description').notNull(),
  orderIndex: integer('order_index').notNull(),
  isCore: boolean('is_core').notNull().default(true),
  status: text('status').notNull().default('pending'), // 'pending' | 'in_progress' | 'submitted' | 'revision_requested' | 'completed'
  dueDate: timestamp('due_date').notNull(),
  completedAt: timestamp('completed_at'),
  completedById: integer('completed_by_id').references(() => users.id),
});

export const documents = pgTable('documents', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  milestoneId: integer('milestone_id')
    .references(() => projectMilestones.id, { onDelete: 'cascade' })
    .notNull(),
  uploadedById: integer('uploaded_by_id')
    .references(() => users.id)
    .notNull(),
  originalName: text('original_name').notNull(),
  storedName: text('stored_name').notNull(),
  mimeType: text('mime_type').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  versionNumber: integer('version_number').notNull().default(1),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feedback = pgTable('feedback', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull(),
  milestoneId: integer('milestone_id').references(() => projectMilestones.id, {
    onDelete: 'set null',
  }),
  authorId: integer('author_id')
    .references(() => users.id)
    .notNull(),
  decision: text('decision').notNull().default('comment'), // 'comment' | 'approved' | 'revision_requested' | 'rejected'
  comment: text('comment').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vivas = pgTable('vivas', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  scheduledAt: timestamp('scheduled_at').notNull(),
  room: text('room').notNull(),
  evaluators: text('evaluators').notNull(),
  notes: text('notes'),
  status: text('status').notNull().default('scheduled'), // 'scheduled' | 'completed' | 'rescheduled'
  scheduledById: integer('scheduled_by_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const evaluationCriteria = pgTable('evaluation_criteria', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  weightPercent: integer('weight_percent').notNull(),
  orderIndex: integer('order_index').notNull(),
});

export const evaluations = pgTable('evaluations', {
  id: serial('id').primaryKey(),
  projectId: integer('project_id')
    .references(() => projects.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  evaluatorId: integer('evaluator_id')
    .references(() => users.id)
    .notNull(),
  totalWeightedScore: real('total_weighted_score').notNull(),
  overallRemarks: text('overall_remarks').notNull(),
  scoresJson: text('scores_json').notNull(),
  submittedAt: timestamp('submitted_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('system'),
  isRead: boolean('is_read').notNull().default(false),
  projectId: integer('project_id').references(() => projects.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: integer('entity_id'),
  summary: text('summary').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  teamMemberships: many(teamMembers),
  ledTeams: many(teams),
  supervisedProjects: many(projects),
  notifications: many(notifications),
}));

export const teamsRelations = relations(teams, ({ one, many }) => ({
  leader: one(users, {
    fields: [teams.leaderId],
    references: [users.id],
  }),
  members: many(teamMembers),
  invitations: many(teamInvitations),
  project: one(projects),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  team: one(teams, {
    fields: [projects.teamId],
    references: [teams.id],
  }),
  supervisor: one(users, {
    fields: [projects.supervisorId],
    references: [users.id],
  }),
  revisions: many(proposalRevisions),
  milestones: many(projectMilestones),
  documents: many(documents),
  feedbackEntries: many(feedback),
  viva: one(vivas),
  evaluation: one(evaluations),
}));
