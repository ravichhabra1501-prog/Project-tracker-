export type UserRole = 'student' | 'supervisor' | 'admin';

export interface SplmsUser {
  id: number;
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  department: string;
  academicId: string | null;
  isWorkspaceOwner: boolean;
  hasPassword?: boolean;
  createdAt: string;
}

export interface TeamMemberInfo {
  id: number;
  name: string;
  email: string;
  academicId: string | null;
  department: string;
  isLeader: boolean;
}

export interface TeamInvitation {
  id: number;
  teamId: number;
  invitedEmail: string;
  invitedById: number;
  status: 'pending' | 'accepted' | 'declined';
  createdAt: string;
  teamName?: string;
  cohort?: string;
  invitedByName?: string;
}

export interface TeamInfo {
  id: number;
  name: string;
  cohort: string;
  leaderId: number;
  leaderName?: string;
  members: TeamMemberInfo[];
  invitations?: TeamInvitation[];
  project?: {
    id: number;
    title: string;
    proposalStatus: string;
  } | null;
}

export interface DocumentRecord {
  id: number;
  projectId: number;
  milestoneId: number;
  uploadedById: number;
  uploadedByName?: string;
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  versionNumber: number;
  notes: string | null;
  createdAt: string;
}

export interface ProjectMilestone {
  id: number;
  projectId: number;
  templateId: number | null;
  name: string;
  description: string;
  orderIndex: number;
  isCore: boolean;
  status: 'pending' | 'in_progress' | 'submitted' | 'revision_requested' | 'completed';
  dueDate: string;
  completedAt: string | null;
  completedById: number | null;
  isOverdue: boolean;
  documents: DocumentRecord[];
}

export interface FeedbackEntry {
  id: number;
  projectId: number;
  milestoneId: number | null;
  authorId: number;
  authorName: string;
  authorRole: string;
  decision: 'comment' | 'approved' | 'revision_requested' | 'rejected';
  comment: string;
  createdAt: string;
}

export interface VivaRecord {
  id: number;
  projectId: number;
  scheduledAt: string;
  room: string;
  evaluators: string;
  notes: string | null;
  status: 'scheduled' | 'completed' | 'rescheduled';
  createdAt: string;
}

export interface EvaluationCriterion {
  id: number;
  name: string;
  description: string;
  weightPercent: number;
  orderIndex: number;
}

export interface EvaluationScoreItem {
  criterionId: number;
  name: string;
  weightPercent: number;
  rawScore: number;
  weightedPoints: number;
  comment: string;
}

export interface EvaluationRecord {
  id: number;
  projectId: number;
  evaluatorId: number;
  evaluatorName: string;
  totalWeightedScore: number;
  overallRemarks: string;
  scores: EvaluationScoreItem[];
  submittedAt: string;
}

export interface ProposalRevision {
  id: number;
  projectId: number;
  version: number;
  title: string;
  abstract: string;
  statusAtEvent: string;
  reviewNotes: string | null;
  actorId: number;
  actorName: string;
  createdAt: string;
}

export interface ProjectDetail {
  id: number;
  teamId: number;
  supervisorId: number | null;
  title: string;
  domain: string;
  abstract: string;
  problemStatement: string;
  objectives: string;
  methodology: string;
  proposalStatus: 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected';
  proposalVersion: number;
  reviewNotes: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  updatedAt: string;
  createdAt: string;
  team: {
    id: number;
    name: string;
    cohort: string;
    leaderId: number;
    members: TeamMemberInfo[];
  } | null;
  supervisor: {
    id: number;
    name: string;
    email: string;
    department: string;
    academicId: string | null;
  } | null;
  milestones: ProjectMilestone[];
  progress: {
    completedMilestones: number;
    totalMilestones: number;
    completionPercent: number;
    overdueCount: number;
    allCoreCompleted: boolean;
  };
  feedback: FeedbackEntry[];
  viva: VivaRecord | null;
  evaluation: EvaluationRecord | null;
  revisions: ProposalRevision[];
}

export interface MilestoneTemplate {
  id: number;
  name: string;
  description: string;
  orderIndex: number;
  defaultDueDays: number;
  isCore: boolean;
}

export interface NotificationItem {
  id: number;
  userId: number;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  projectId: number | null;
  createdAt: string;
}

export interface AuditLogItem {
  id: number;
  actorId: number | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: number | null;
  summary: string;
  createdAt: string;
}
