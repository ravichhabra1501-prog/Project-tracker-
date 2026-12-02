import fs from 'fs';
import path from 'path';
import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  auditLogs,
  documents,
  evaluationCriteria,
  evaluations,
  feedback,
  milestoneTemplates,
  notifications,
  projectMilestones,
  projects,
  proposalRevisions,
  teamInvitations,
  teamMembers,
  teams,
  users,
  vivas,
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeedData(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeedIfEmpty().catch((err) => {
      seedPromise = null;
      console.error('Seed initialization failed:', err);
    });
  }
  return seedPromise;
}

async function runSeedIfEmpty(): Promise<void> {
  const existingTemplates = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(milestoneTemplates);

  if ((existingTemplates[0]?.count ?? 0) === 0) {
    await db.insert(milestoneTemplates).values([
      {
        name: 'Requirements Analysis',
        description: 'Functional & non-functional specification, stakeholder interviews, and SRS sign-off.',
        orderIndex: 1,
        defaultDueDays: 14,
        isCore: true,
      },
      {
        name: 'System Design',
        description: 'High-level architecture, component diagrams, API contracts, and sequence flows.',
        orderIndex: 2,
        defaultDueDays: 28,
        isCore: true,
      },
      {
        name: 'Database Design',
        description: 'Normalized ER schema, indexing strategy, integrity constraints, and migration plan.',
        orderIndex: 3,
        defaultDueDays: 42,
        isCore: true,
      },
      {
        name: 'Implementation',
        description: 'Core system modules, role-based security, and integration across application tiers.',
        orderIndex: 4,
        defaultDueDays: 70,
        isCore: true,
      },
      {
        name: 'Testing',
        description: 'Unit, integration, RBAC verification, and acceptance test execution reports.',
        orderIndex: 5,
        defaultDueDays: 84,
        isCore: true,
      },
      {
        name: 'Documentation',
        description: 'Final dissertation report, deployment runbook, and technical user manual.',
        orderIndex: 6,
        defaultDueDays: 98,
        isCore: true,
      },
      {
        name: 'Final Presentation',
        description: 'Viva defense deck, live system walkthrough script, and executive summary.',
        orderIndex: 7,
        defaultDueDays: 112,
        isCore: true,
      },
    ]);
  }

  const existingCriteria = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(evaluationCriteria);

  if ((existingCriteria[0]?.count ?? 0) === 0) {
    await db.insert(evaluationCriteria).values([
      {
        name: 'Problem Understanding',
        description: 'Clarity of research framing, scope boundaries, and domain motivation.',
        weightPercent: 10,
        orderIndex: 1,
      },
      {
        name: 'Requirements',
        description: 'Completeness of functional specifications, business rules, and traceability.',
        weightPercent: 10,
        orderIndex: 2,
      },
      {
        name: 'Design',
        description: 'Coherence of system architecture, database schema, and interface clarity.',
        weightPercent: 15,
        orderIndex: 3,
      },
      {
        name: 'Implementation',
        description: 'Code quality, security enforcement, reliability, and completeness of features.',
        weightPercent: 25,
        orderIndex: 4,
      },
      {
        name: 'Testing',
        description: 'Coverage of test plans, edge-case validation, and defect resolution.',
        weightPercent: 15,
        orderIndex: 5,
      },
      {
        name: 'Documentation',
        description: 'Rigour of technical reports, API specs, and operational handoff guides.',
        weightPercent: 10,
        orderIndex: 6,
      },
      {
        name: 'Presentation',
        description: 'Viva defense clarity, live demonstration quality, and Q&A depth.',
        weightPercent: 15,
        orderIndex: 7,
      },
    ]);
  }

  const existingProjects = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(projects);

  if ((existingProjects[0]?.count ?? 0) > 0) {
    return;
  }

  // Ensure local uploads directory has valid sample artifacts for seeded documents
  const uploadsRoot = path.resolve(process.cwd(), 'uploads');
  fs.mkdirSync(uploadsRoot, { recursive: true });
  const sampleSpecs = [
    {
      filename: 'seed-apex-srs-v1.txt',
      content: 'SPLMS Seeded Deliverable: Adaptive Campus Microgrid Controller - Requirements Analysis (v1.0)\nStatus: Approved\nPrepared by Team Apex.',
    },
    {
      filename: 'seed-apex-srs-v2.txt',
      content: 'SPLMS Seeded Deliverable: Adaptive Campus Microgrid Controller - Requirements Analysis (v2.0)\nUpdated latency bounds and fault tolerance criteria.',
    },
    {
      filename: 'seed-meridian-architecture.txt',
      content: 'SPLMS Seeded Deliverable: Clinical Triage Queue Prioritization Engine - System Architecture & API Specification.',
    },
  ];
  for (const file of sampleSpecs) {
    const filePath = path.join(uploadsRoot, file.filename);
    if (!fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, file.content, 'utf8');
    }
  }

  // Insert seeded academic users
  const seededUsers = await db
    .insert(users)
    .values([
      {
        uid: 'seed-supervisor-vance',
        email: 'elena.vance@splms.edu',
        name: 'Dr. Elena Vance',
        role: 'supervisor',
        department: 'Computer Science & Engineering',
        academicId: 'FAC-201',
        isWorkspaceOwner: false,
      },
      {
        uid: 'seed-supervisor-thorne',
        email: 'marcus.thorne@splms.edu',
        name: 'Prof. Marcus Thorne',
        role: 'supervisor',
        department: 'Software Engineering',
        academicId: 'FAC-208',
        isWorkspaceOwner: false,
      },
      {
        uid: 'seed-student-maya',
        email: 'maya.lin@splms.edu',
        name: 'Maya Lin',
        role: 'student',
        department: 'Computer Science & Engineering',
        academicId: 'CS-2026-104',
        isWorkspaceOwner: false,
      },
      {
        uid: 'seed-student-liam',
        email: 'liam.patel@splms.edu',
        name: 'Liam Patel',
        role: 'student',
        department: 'Computer Science & Engineering',
        academicId: 'CS-2026-112',
        isWorkspaceOwner: false,
      },
      {
        uid: 'seed-student-sofia',
        email: 'sofia.reyes@splms.edu',
        name: 'Sofia Reyes',
        role: 'student',
        department: 'Software Engineering',
        academicId: 'SE-2026-118',
        isWorkspaceOwner: false,
      },
      {
        uid: 'seed-student-noah',
        email: 'noah.takahashi@splms.edu',
        name: 'Noah Takahashi',
        role: 'student',
        department: 'Software Engineering',
        academicId: 'SE-2026-203',
        isWorkspaceOwner: false,
      },
      {
        uid: 'seed-student-amara',
        email: 'amara.okafor@splms.edu',
        name: 'Amara Okafor',
        role: 'student',
        department: 'Computer Science & Engineering',
        academicId: 'CS-2026-215',
        isWorkspaceOwner: false,
      },
    ])
    .onConflictDoNothing()
    .returning();

  if (seededUsers.length < 7) return;

  const [vance, thorne, maya, liam, sofia, noah, amara] = seededUsers;
  const templates = await db
    .select()
    .from(milestoneTemplates)
    .orderBy(milestoneTemplates.orderIndex);
  const criteria = await db
    .select()
    .from(evaluationCriteria)
    .orderBy(evaluationCriteria.orderIndex);

  const now = new Date();
  const dayMs = 24 * 60 * 60 * 1000;

  // Create 4 teams
  const [teamApex, teamMeridian, teamQuorum, teamAtlas] = await db
    .insert(teams)
    .values([
      { name: 'Team Apex', cohort: 'Fall 2026', leaderId: maya.id },
      { name: 'Team Meridian', cohort: 'Fall 2026', leaderId: sofia.id },
      { name: 'Team Quorum', cohort: 'Fall 2026', leaderId: noah.id },
      { name: 'Team Atlas', cohort: 'Fall 2026', leaderId: amara.id },
    ])
    .returning();

  await db.insert(teamMembers).values([
    { teamId: teamApex.id, userId: maya.id },
    { teamId: teamApex.id, userId: liam.id },
    { teamId: teamMeridian.id, userId: sofia.id },
    { teamId: teamQuorum.id, userId: noah.id },
    { teamId: teamAtlas.id, userId: amara.id },
  ]);

  await db.insert(teamInvitations).values({
    teamId: teamMeridian.id,
    invitedEmail: 'noah.takahashi@splms.edu',
    invitedById: sofia.id,
    status: 'declined',
  });

  // Create 4 projects across lifecycle stages
  const [projApex, projMeridian, projQuorum, projAtlas] = await db
    .insert(projects)
    .values([
      {
        teamId: teamApex.id,
        supervisorId: vance.id,
        title: 'Adaptive Campus Microgrid Controller',
        domain: 'Embedded & Energy Systems',
        abstract:
          'A distributed load-balancing controller predicting solar generation and HVAC demand across campus buildings to minimize peak grid draw.',
        problemStatement:
          'Campus sub-meters operate independently without predictive load-shedding, causing costly peak demand tariffs during afternoon teaching blocks.',
        objectives:
          '1. Aggregate telemetry from 12 building meters.\n2. Forecast 4-hour solar yield.\n3. Dispatch automated HVAC setpoint schedules with manual override.',
        methodology:
          'Time-series forecasting in Python paired with an event-driven PostgreSQL telemetry store and role-gated facility operator dashboard.',
        proposalStatus: 'approved',
        proposalVersion: 1,
        reviewNotes: 'Approved by Academic Committee. Strong empirical baseline and clear telemetry constraints.',
        submittedAt: new Date(now.getTime() - 95 * dayMs),
        approvedAt: new Date(now.getTime() - 92 * dayMs),
      },
      {
        teamId: teamMeridian.id,
        supervisorId: thorne.id,
        title: 'Clinical Triage Queue Prioritization Engine',
        domain: 'Healthcare Informatics',
        abstract:
          'Rule-audited emergency intake queue manager enabling triage nurses to log vitals, flag deterioration alerts, and coordinate bay handoffs.',
        problemStatement:
          'Paper-based waiting room reassessments delay escalation for patients with subtle vital-sign drift.',
        objectives:
          '1. Digitize structured intake scoring.\n2. Surface overdue reassessment timers.\n3. Maintain immutable handoff audit logs.',
        methodology:
          'Iterative clinical workflow modeling with role-isolated Express APIs and deterministic scoring matrices.',
        proposalStatus: 'approved',
        proposalVersion: 2,
        reviewNotes: 'Approved after v2 revision clarifying HIPAA-aligned access boundaries.',
        submittedAt: new Date(now.getTime() - 60 * dayMs),
        approvedAt: new Date(now.getTime() - 56 * dayMs),
      },
      {
        teamId: teamQuorum.id,
        supervisorId: null,
        title: 'Autonomous Accessibility Audit Suite',
        domain: 'Web Engineering & Compliance',
        abstract:
          'Automated WCAG 2.2 AA contrast, focus-order, and ARIA landmark scanner integrated into CI pipelines for university course portals.',
        problemStatement:
          'Departmental web portals frequently regress on keyboard navigation and screen-reader semantics between semester updates.',
        objectives:
          '1. Crawl authenticated portal routes.\n2. Generate actionable remediation tickets.\n3. Track compliance trendlines per department.',
        methodology:
          'Headless browser DOM inspection with axe-core rule extensions and structured PostgreSQL audit snapshots.',
        proposalStatus: 'submitted',
        proposalVersion: 1,
        reviewNotes: null,
        submittedAt: new Date(now.getTime() - 2 * dayMs),
        approvedAt: null,
      },
      {
        teamId: teamAtlas.id,
        supervisorId: null,
        title: 'Distributed Lab Inventory Ledger',
        domain: 'Enterprise Operations',
        abstract:
          'Cross-laboratory equipment reservation and calibration tracking platform for electronics and robotics benches.',
        problemStatement:
          'Shared oscilloscopes and calibration kits lack unified custody logs across engineering labs.',
        objectives:
          '1. Track check-in/check-out custody.\n2. Alert technicians on overdue calibration.\n3. Export semester utilization reports.',
        methodology:
          'Barcode-assisted reservation ledger built on relational PostgreSQL constraints.',
        proposalStatus: 'rejected',
        proposalVersion: 1,
        reviewNotes:
          'Please tighten the scope around calibration certificate expiry rules and specify conflict resolution for concurrent lab bookings before resubmitting.',
        submittedAt: new Date(now.getTime() - 10 * dayMs),
        approvedAt: null,
      },
    ])
    .returning();

  // Proposal revision history
  await db.insert(proposalRevisions).values([
    {
      projectId: projApex.id,
      version: 1,
      title: projApex.title,
      abstract: projApex.abstract,
      statusAtEvent: 'approved',
      reviewNotes: projApex.reviewNotes,
      actorId: maya.id,
      createdAt: new Date(now.getTime() - 95 * dayMs),
    },
    {
      projectId: projMeridian.id,
      version: 1,
      title: projMeridian.title,
      abstract: 'Initial draft focusing on intake queue sorting.',
      statusAtEvent: 'rejected',
      reviewNotes: 'Clarify role separation between triage nurses and charge physicians.',
      actorId: sofia.id,
      createdAt: new Date(now.getTime() - 64 * dayMs),
    },
    {
      projectId: projMeridian.id,
      version: 2,
      title: projMeridian.title,
      abstract: projMeridian.abstract,
      statusAtEvent: 'approved',
      reviewNotes: projMeridian.reviewNotes,
      actorId: sofia.id,
      createdAt: new Date(now.getTime() - 60 * dayMs),
    },
    {
      projectId: projQuorum.id,
      version: 1,
      title: projQuorum.title,
      abstract: projQuorum.abstract,
      statusAtEvent: 'submitted',
      reviewNotes: null,
      actorId: noah.id,
      createdAt: new Date(now.getTime() - 2 * dayMs),
    },
    {
      projectId: projAtlas.id,
      version: 1,
      title: projAtlas.title,
      abstract: projAtlas.abstract,
      statusAtEvent: 'rejected',
      reviewNotes: projAtlas.reviewNotes,
      actorId: amara.id,
      createdAt: new Date(now.getTime() - 10 * dayMs),
    },
  ]);

  // Milestones for Team Apex (all 7 completed!)
  const apexMilestones = await db
    .insert(projectMilestones)
    .values(
      templates.map((t, idx) => ({
        projectId: projApex.id,
        templateId: t.id,
        name: t.name,
        description: t.description,
        orderIndex: t.orderIndex,
        isCore: t.isCore,
        status: 'completed',
        dueDate: new Date(now.getTime() - (70 - idx * 9) * dayMs),
        completedAt: new Date(now.getTime() - (72 - idx * 9) * dayMs),
        completedById: vance.id,
      }))
    )
    .returning();

  // Milestones for Team Meridian (4 completed, 1 submitted, 1 overdue in_progress, 1 pending)
  const meridianStatuses = [
    'completed',
    'completed',
    'completed',
    'completed',
    'submitted',
    'in_progress',
    'pending',
  ];
  const meridianDayOffsets = [-42, -30, -20, -8, 2, -2, 18];
  const meridianMilestones = await db
    .insert(projectMilestones)
    .values(
      templates.map((t, idx) => ({
        projectId: projMeridian.id,
        templateId: t.id,
        name: t.name,
        description: t.description,
        orderIndex: t.orderIndex,
        isCore: t.isCore,
        status: meridianStatuses[idx],
        dueDate: new Date(now.getTime() + meridianDayOffsets[idx] * dayMs),
        completedAt:
          meridianStatuses[idx] === 'completed'
            ? new Date(now.getTime() + (meridianDayOffsets[idx] - 1) * dayMs)
            : null,
        completedById: meridianStatuses[idx] === 'completed' ? thorne.id : null,
      }))
    )
    .returning();

  // Seeded versioned documents
  await db.insert(documents).values([
    {
      projectId: projApex.id,
      milestoneId: apexMilestones[0].id,
      uploadedById: maya.id,
      originalName: 'Apex_Requirements_Specification_v1.txt',
      storedName: 'seed-apex-srs-v1.txt',
      mimeType: 'text/plain',
      sizeBytes: 142,
      versionNumber: 1,
      notes: 'Initial stakeholder SRS submission.',
    },
    {
      projectId: projApex.id,
      milestoneId: apexMilestones[0].id,
      uploadedById: liam.id,
      originalName: 'Apex_Requirements_Specification_v2.txt',
      storedName: 'seed-apex-srs-v2.txt',
      mimeType: 'text/plain',
      sizeBytes: 158,
      versionNumber: 2,
      notes: 'Revised latency thresholds per Dr. Vance feedback.',
    },
    {
      projectId: projMeridian.id,
      milestoneId: meridianMilestones[1].id,
      uploadedById: sofia.id,
      originalName: 'Meridian_System_Architecture.txt',
      storedName: 'seed-meridian-architecture.txt',
      mimeType: 'text/plain',
      sizeBytes: 121,
      versionNumber: 1,
      notes: 'Architecture diagram & API boundary notes.',
    },
  ]);

  // Seeded feedback
  await db.insert(feedback).values([
    {
      projectId: projApex.id,
      milestoneId: apexMilestones[0].id,
      authorId: vance.id,
      decision: 'approved',
      comment: 'Requirements v2 clearly separates building-level telemetry failure modes from grid fallback rules. Approved.',
    },
    {
      projectId: projApex.id,
      milestoneId: apexMilestones[6].id,
      authorId: vance.id,
      decision: 'approved',
      comment: 'Final presentation deck is concise and backed by real simulation benchmarks. Ready for viva defense.',
    },
    {
      projectId: projMeridian.id,
      milestoneId: meridianMilestones[4].id,
      authorId: thorne.id,
      decision: 'comment',
      comment: 'Testing report uploaded; please ensure edge cases for simultaneous bay reassignment are highlighted before sign-off.',
    },
  ]);

  // Seeded Viva for Team Apex (since all 7 core milestones are completed!)
  await db.insert(vivas).values({
    projectId: projApex.id,
    scheduledAt: new Date(now.getTime() + 4 * dayMs),
    room: 'Engineering Seminar Hall B-204',
    evaluators: 'Dr. Elena Vance, Prof. Marcus Thorne, Dr. A. Kulkarni (External)',
    notes: '20-minute system demonstration followed by 15-minute committee Q&A.',
    status: 'scheduled',
    scheduledById: vance.id,
  });

  // Seeded Weighted Evaluation for Team Apex
  const apexRawScores = [92, 90, 88, 90, 86, 85, 90];
  const scoreBreakdown = criteria.map((c, idx) => {
    const rawScore = apexRawScores[idx] ?? 85;
    const weightedPoints = Number(((rawScore * c.weightPercent) / 100).toFixed(2));
    return {
      criterionId: c.id,
      name: c.name,
      weightPercent: c.weightPercent,
      rawScore,
      weightedPoints,
      comment: 'Meets senior capstone honours benchmark.',
    };
  });
  const totalWeightedScore = Number(
    scoreBreakdown.reduce((sum, item) => sum + item.weightedPoints, 0).toFixed(2)
  );

  await db.insert(evaluations).values({
    projectId: projApex.id,
    evaluatorId: vance.id,
    totalWeightedScore,
    overallRemarks:
      'Exemplary systems engineering discipline across specification, database normalization, and live telemetry verification.',
    scoresJson: JSON.stringify(scoreBreakdown),
  });

  // Seeded notifications
  await db.insert(notifications).values([
    {
      userId: maya.id,
      title: 'Viva Defense Scheduled',
      message: 'Your final viva for Adaptive Campus Microgrid Controller is scheduled in Engineering Seminar Hall B-204.',
      category: 'viva',
      projectId: projApex.id,
    },
    {
      userId: sofia.id,
      title: 'Documentation Milestone Overdue',
      message: 'Milestone "Documentation" has passed its target deadline. Please upload your latest draft for review.',
      category: 'milestone',
      projectId: projMeridian.id,
    },
  ]);

  // Seeded audit logs
  await db.insert(auditLogs).values([
    {
      actorId: maya.id,
      actorEmail: maya.email,
      actorRole: 'student',
      action: 'PROPOSAL_SUBMITTED',
      entityType: 'project',
      entityId: projApex.id,
      summary: 'Team Apex submitted proposal v1: Adaptive Campus Microgrid Controller',
      createdAt: new Date(now.getTime() - 95 * dayMs),
    },
    {
      actorId: vance.id,
      actorEmail: vance.email,
      actorRole: 'supervisor',
      action: 'MILESTONE_COMPLETED',
      entityType: 'milestone',
      entityId: apexMilestones[6].id,
      summary: 'Dr. Elena Vance marked Final Presentation complete for Adaptive Campus Microgrid Controller',
      createdAt: new Date(now.getTime() - 6 * dayMs),
    },
    {
      actorId: vance.id,
      actorEmail: vance.email,
      actorRole: 'supervisor',
      action: 'EVALUATION_SUBMITTED',
      entityType: 'evaluation',
      entityId: projApex.id,
      summary: `Submitted weighted evaluation (${totalWeightedScore}%) for Adaptive Campus Microgrid Controller`,
      createdAt: new Date(now.getTime() - 3 * dayMs),
    },
    {
      actorId: noah.id,
      actorEmail: noah.email,
      actorRole: 'student',
      action: 'PROPOSAL_SUBMITTED',
      entityType: 'project',
      entityId: projQuorum.id,
      summary: 'Team Quorum submitted proposal v1: Autonomous Accessibility Audit Suite',
      createdAt: new Date(now.getTime() - 2 * dayMs),
    },
  ]);
}
