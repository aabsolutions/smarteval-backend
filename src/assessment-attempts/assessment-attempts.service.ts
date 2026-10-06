import { Injectable, NotFoundException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectModel, InjectConnection } from '@nestjs/mongoose';
import { Model, Types, Connection } from 'mongoose';
import { AssessmentAttempt, AssessmentAttemptDocument, AttemptStatus, AttemptSource } from './assessment-attempt.schema';
import { Assessment, AssessmentDocument } from '../assessments/assessment.schema';
import { Question, QuestionDocument } from '../questions/question.schema';
import { LateRequest, LateRequestDocument, LateRequestStatus } from '../late-requests/late-request.schema';

@Injectable()
export class AssessmentAttemptsService {
  constructor(
    @InjectModel(AssessmentAttempt.name) private attemptModel: Model<AssessmentAttemptDocument>,
    @InjectModel(Assessment.name) private assessmentModel: Model<AssessmentDocument>,
    @InjectModel(Question.name) private questionModel: Model<QuestionDocument>,
    @InjectModel(LateRequest.name) private lateRequestModel: Model<LateRequestDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  private sanitizeAttempt(attempt: any): any {
    const attemptObj = attempt.toObject ? attempt.toObject() : attempt;
    if (attemptObj.status !== AttemptStatus.COMPLETED) {
      if (attemptObj.questionsPulled) {
        attemptObj.questionsPulled.forEach(q => {
          delete q.correctAnswers;
        });
      }
    }
    return attemptObj;
  }

  async startAttempt(assessmentId: string, studentId: string): Promise<AssessmentAttempt> {
    const assessment = await this.assessmentModel.findById(assessmentId);
    if (!assessment) throw new NotFoundException('Assessment not found');

    const now = new Date();
    if (now < assessment.startTime) {
      throw new BadRequestException('El examen aún no ha comenzado, revisa la fecha y hora de inicio.');
    }
    const approvedRequest = await this.lateRequestModel.findOne({
      assessmentId: new Types.ObjectId(assessmentId),
      studentId: new Types.ObjectId(studentId),
      status: LateRequestStatus.APROBADA
    });

    const isLateStudent = !!approvedRequest;
    
    if (!isLateStudent && now > assessment.endTime) {
      throw new BadRequestException('El plazo para rendir este examen ya ha finalizado.');
    }
    
    if (isLateStudent && approvedRequest.extensionUntil && now > approvedRequest.extensionUntil) {
      throw new BadRequestException('El plazo de tu extensión para rendir este examen ha expirado.');
    }

    const inProgress = await this.attemptModel.findOne({
      assessmentId: new Types.ObjectId(assessmentId),
      studentId: new Types.ObjectId(studentId),
      status: AttemptStatus.IN_PROGRESS
    });

    if (inProgress) {
      return inProgress;
    }

    const paperPending = await this.attemptModel.findOne({
      assessmentId: new Types.ObjectId(assessmentId),
      studentId: new Types.ObjectId(studentId),
      status: AttemptStatus.PAPER_PENDING,
      source: AttemptSource.PAPER
    });

    if (paperPending) {
      throw new BadRequestException('Tu evaluación fue asignada en formato papel.');
    }

    const previousAttempts = await this.attemptModel.countDocuments({
      assessmentId: new Types.ObjectId(assessmentId),
      studentId: new Types.ObjectId(studentId),
      isArchived: { $ne: true }
    });

    if (previousAttempts >= assessment.maxAttempts) {
      throw new BadRequestException(`Ya has alcanzado el máximo de intentos (${assessment.maxAttempts})`);
    }

    let randomQuestions;
    if (assessment.isCumulative && assessment.cumulativeQuestionIds && assessment.cumulativeQuestionIds.length > 0) {
      randomQuestions = await this.questionModel.find({
        _id: { $in: assessment.cumulativeQuestionIds }
      }).exec();
      
      // Shuffle the selected questions for anti-cheat randomness
      randomQuestions.sort(() => Math.random() - 0.5);
      if (assessment.totalQuestionsToPull && assessment.totalQuestionsToPull > 0) {
        randomQuestions = randomQuestions.slice(0, assessment.totalQuestionsToPull);
      }
    } else {
      const pipeline = [
        { $match: { topicId: assessment.topicId } },
        { $sample: { size: assessment.totalQuestionsToPull } }
      ];
      randomQuestions = await this.questionModel.aggregate(pipeline);
    }

    if (!randomQuestions || randomQuestions.length === 0) {
      throw new BadRequestException('No hay preguntas disponibles para armar este examen');
    }

    let maxScore = 0;
    const snapshotQuestions = randomQuestions.map(q => {
      maxScore += q.points || 1;
      
      let options = q.options || [];
      let correctAnswers = q.correctAnswers || [];

      if (assessment.shuffleOptions && options.length > 0) {
        if (q.type !== 'matching') {
          options = [...options].sort(() => Math.random() - 0.5);
        }
      }

      let matchingOptions = [];
      if (q.type === 'matching' && correctAnswers.length > 0) {
        matchingOptions = [...correctAnswers];
        // Fisher-Yates shuffle for robust randomization of right column
        for (let i = matchingOptions.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const temp = matchingOptions[i];
          matchingOptions[i] = matchingOptions[j];
          matchingOptions[j] = temp;
        }
      }

      return {
        questionId: q._id.toString(),
        type: q.type,
        statement: q.statement,
        options: options,
        correctAnswers: correctAnswers,
        matchingOptions: matchingOptions,
        points: q.points || 1,
        imageUrl: q.imageUrl
      };
    });

    const newAttempt = new this.attemptModel({
      assessmentId: new Types.ObjectId(assessmentId),
      studentId: new Types.ObjectId(studentId),
      startTime: now,
      status: AttemptStatus.IN_PROGRESS,
      questionsPulled: snapshotQuestions,
      maxScore: maxScore
    });

    const savedAttempt = await newAttempt.save();
    return this.sanitizeAttempt(savedAttempt);
  }

  async getEligibleStudentsForPaper(assessmentId: string): Promise<any[]> {
    const assessment = await this.assessmentModel.findById(assessmentId);
    if (!assessment) throw new NotFoundException('Assessment not found');

    const StudentModel = this.connection.model('Student');
    const UserModel = this.connection.model('User');
    
    const students = await StudentModel.find({ groupId: { $in: assessment.groupIds } }).exec();
    const identifiers = students.map((s: any) => s.identifier);
    const users = await UserModel.find({ username: { $in: identifiers } }).exec();
    
    const userIds = users.map((u: any) => u._id);
    const existingAttempts = await this.attemptModel.find({
      assessmentId: new Types.ObjectId(assessmentId),
      studentId: { $in: userIds },
      isArchived: { $ne: true }
    }).select('studentId');

    const existingStudentIds = existingAttempts.map(a => a.studentId.toString());

    const eligibleUsers = users.filter((u: any) => !existingStudentIds.includes(u._id.toString()));

    const result = eligibleUsers.map((u: any) => ({
      _id: u._id,
      name: u.name,
      username: u.username,
      email: u.email
    }));

    result.sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    return result;
  }

  async generatePaperAttempts(assessmentId: string, studentIds: string[]): Promise<AssessmentAttempt[]> {
    const assessment = await this.assessmentModel.findById(assessmentId);
    if (!assessment) throw new NotFoundException('Assessment not found');

    if (!studentIds || studentIds.length === 0) {
      const StudentModel = this.connection.model('Student');
      const UserModel = this.connection.model('User');
      
      const students = await StudentModel.find({ groupId: { $in: assessment.groupIds } }).exec();
      const identifiers = students.map((s: any) => s.identifier);
      const users = await UserModel.find({ username: { $in: identifiers } }).exec();
      studentIds = users.map((u: any) => u._id.toString());
    }

    const createdAttempts = [];
    for (const studentId of studentIds) {
      // Check if attempt exists
      const existing = await this.attemptModel.findOne({
        assessmentId: new Types.ObjectId(assessmentId),
        studentId: new Types.ObjectId(studentId),
        isArchived: { $ne: true }
      });
      if (existing) continue; // Skip if student already has an attempt

      let randomQuestions;
      if (assessment.isCumulative && assessment.cumulativeQuestionIds && assessment.cumulativeQuestionIds.length > 0) {
        randomQuestions = await this.questionModel.find({
          _id: { $in: assessment.cumulativeQuestionIds }
        }).exec();
        randomQuestions.sort(() => Math.random() - 0.5);
        if (assessment.totalQuestionsToPull && assessment.totalQuestionsToPull > 0) {
          randomQuestions = randomQuestions.slice(0, assessment.totalQuestionsToPull);
        }
      } else {
        const pipeline = [
          { $match: { topicId: assessment.topicId } },
          { $sample: { size: assessment.totalQuestionsToPull } }
        ];
        randomQuestions = await this.questionModel.aggregate(pipeline);
      }
      
      if (!randomQuestions || randomQuestions.length === 0) continue;

      let maxScore = 0;
      const snapshotQuestions = randomQuestions.map(q => {
        maxScore += q.points || 1;
        let options = q.options || [];
        let correctAnswers = q.correctAnswers || [];

        if (assessment.shuffleOptions && options.length > 0) {
          if (q.type !== 'matching') {
            options = [...options].sort(() => Math.random() - 0.5);
          }
        }

        let matchingOptions = [];
        if (q.type === 'matching' && correctAnswers.length > 0) {
          matchingOptions = [...correctAnswers];
          for (let i = matchingOptions.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const temp = matchingOptions[i];
            matchingOptions[i] = matchingOptions[j];
            matchingOptions[j] = temp;
          }
        }

        return {
          questionId: q._id.toString(),
          type: q.type,
          statement: q.statement,
          options: options,
          correctAnswers: correctAnswers,
          matchingOptions: matchingOptions,
          points: q.points || 1,
          imageUrl: q.imageUrl
        };
      });

      const newAttempt = new this.attemptModel({
        assessmentId: new Types.ObjectId(assessmentId),
        studentId: new Types.ObjectId(studentId),
        startTime: new Date(), // They will take it later, but we create it now
        status: AttemptStatus.PAPER_PENDING,
        source: AttemptSource.PAPER,
        questionsPulled: snapshotQuestions,
        maxScore: maxScore
      });

      const savedAttempt = await newAttempt.save();
      const populatedAttempt = await savedAttempt.populate('studentId', 'name username');
      createdAttempts.push(populatedAttempt);
    }
    return createdAttempts;
  }

  async submitPaperAttempt(
    attemptId: string, 
    studentId: string, 
    studentAnswers: { questionId: string, answers: string[] }[]
  ): Promise<AssessmentAttempt> {
    const attempt = await this.attemptModel.findOne({ 
      _id: attemptId, 
      studentId: new Types.ObjectId(studentId),
      source: AttemptSource.PAPER 
    }).populate('assessmentId');
    
    if (!attempt) throw new NotFoundException('Paper attempt not found');
    
    if (attempt.status === AttemptStatus.COMPLETED) {
      throw new BadRequestException('This attempt is already submitted');
    }

    const now = new Date();
    let score = 0;
    const answersMap = new Map();
    studentAnswers.forEach(sa => answersMap.set(sa.questionId, sa.answers));

    attempt.questionsPulled.forEach(q => {
      const sAns = answersMap.get(q.questionId) || [];
      let isCorrect = false;

      if (q.type === 'single-choice' || q.type === 'true-false') {
        if (sAns.length > 0 && q.correctAnswers.length > 0 && sAns[0] === q.correctAnswers[0]) {
          isCorrect = true;
        }
      } else if (q.type === 'multiple-choice') {
        if (sAns.length === q.correctAnswers.length) {
          const sortedS = [...sAns].sort();
          const sortedC = [...q.correctAnswers].sort();
          isCorrect = sortedS.every((val, index) => val === sortedC[index]);
        }
      } else if (q.type === 'fill-blank') {
        if (sAns.length > 0) {
          const normalizeStr = (str: string) => (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
          const userAns = normalizeStr(sAns[0]);
          isCorrect = q.correctAnswers.some(c => normalizeStr(c) === userAns);
        }
      } else if (q.type === 'matching') {
        let correctPairs = 0;
        const totalPairs = q.correctAnswers.length;
        for (let i = 0; i < totalPairs; i++) {
          if (sAns[i] && sAns[i] === q.correctAnswers[i]) {
            correctPairs++;
          }
        }
        if (correctPairs > 0) {
          score += (correctPairs / totalPairs) * q.points;
          if (correctPairs === totalPairs) {
            isCorrect = true;
          }
        }
      }

      if (isCorrect && q.type !== 'matching') {
        score += q.points;
      }
    });

    attempt.studentAnswers = studentAnswers;
    attempt.score = score;
    attempt.status = AttemptStatus.COMPLETED;
    attempt.endTime = now;
    
    return attempt.save();
  }

  async submitAttempt(
    attemptId: string, 
    studentId: string, 
    studentAnswers: { questionId: string, answers: string[] }[],
    antiCheatLog?: any,
    isTimeout?: boolean
  ): Promise<AssessmentAttempt> {
    const attempt = await this.attemptModel.findOne({ _id: attemptId, studentId: new Types.ObjectId(studentId) }).populate('assessmentId');
    if (!attempt) throw new NotFoundException('Attempt not found');
    
    if (attempt.status === AttemptStatus.COMPLETED) {
      throw new BadRequestException('This attempt is already submitted');
    }

    const assessment = attempt.assessmentId as unknown as Assessment;
    const now = new Date();
    let outOfTime = false;

    // Validación estricta de tiempo (dejamos 5 minutos de gracia por latencia)
    if (assessment.durationMinutes) {
      const allowedTimeMs = (assessment.durationMinutes + 5) * 60 * 1000;
      const timeTakenMs = now.getTime() - attempt.startTime.getTime();
      if (timeTakenMs > allowedTimeMs) {
        outOfTime = true;
      }
    }

    let score = 0;
    const answersMap = new Map();
    studentAnswers.forEach(sa => answersMap.set(sa.questionId, sa.answers));

    attempt.questionsPulled.forEach(q => {
      const sAns = answersMap.get(q.questionId) || [];
      let isCorrect = false;

      if (q.type === 'single-choice' || q.type === 'true-false') {
        if (sAns.length > 0 && q.correctAnswers.length > 0 && sAns[0] === q.correctAnswers[0]) {
          isCorrect = true;
        }
      } else if (q.type === 'multiple-choice') {
        if (sAns.length === q.correctAnswers.length) {
          const sortedS = [...sAns].sort();
          const sortedC = [...q.correctAnswers].sort();
          isCorrect = sortedS.every((val, index) => val === sortedC[index]);
        }
      } else if (q.type === 'fill-blank') {
        if (sAns.length > 0) {
          const normalizeStr = (str: string) => (str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim().replace(/\s+/g, ' ');
          const userAns = normalizeStr(sAns[0]);
          isCorrect = q.correctAnswers.some(c => normalizeStr(c) === userAns);
        }
      } else if (q.type === 'matching') {
        let correctPairs = 0;
        const totalPairs = q.correctAnswers.length;
        // sAns length might be less if not fully answered, but we check by index
        for (let i = 0; i < totalPairs; i++) {
          if (sAns[i] && sAns[i] === q.correctAnswers[i]) {
            correctPairs++;
          }
        }
        if (correctPairs > 0) {
          score += (correctPairs / totalPairs) * q.points;
          if (correctPairs === totalPairs) {
            isCorrect = true;
          }
        }
      }

      if (isCorrect && q.type !== 'matching') {
        score += q.points;
      }
    });

    attempt.studentAnswers = studentAnswers;
    attempt.score = score;
    attempt.status = AttemptStatus.COMPLETED;
    attempt.endTime = now;
    
    if (antiCheatLog) attempt.antiCheatLog = antiCheatLog;
    if (isTimeout) attempt.isTimeout = true;
    if (outOfTime) attempt.outOfTime = true;

    return attempt.save();
  }

  async getAttemptStatus(assessmentId: string, studentId: string): Promise<any> {
    const attempts = await this.attemptModel.find({
      assessmentId: new Types.ObjectId(assessmentId),
      studentId: new Types.ObjectId(studentId),
      isArchived: { $ne: true }
    }).sort({ createdAt: -1 }).exec();

    return {
      attemptsCount: attempts.length,
      history: attempts.map(a => this.sanitizeAttempt(a)),
      serverTime: new Date().toISOString()
    };
  }

  async getStudentLeaderboard(studentId: string): Promise<any[]> {
    const StudentModel = this.connection.model('Student');
    const UserModel = this.connection.model('User');

    // Find the current user to get their group
    const user = await UserModel.findById(studentId);
    if (!user) throw new NotFoundException('User not found');

    const studentProfile = await StudentModel.findOne({ identifier: user.username });
    if (!studentProfile) return [];

    const groupId = studentProfile.groupId;
    
    // Get all students in the same group
    const groupStudents = await StudentModel.find({ groupId });
    const identifiers = groupStudents.map(s => s.identifier);
    const users = await UserModel.find({ username: { $in: identifiers } });
    
    const userIds = users.map(u => u._id);

    // Get non-archived assessments for this group
    const assessments = await this.assessmentModel.find({
      groupIds: groupId,
      isArchived: { $ne: true }
    });
    
    const assessmentIds = assessments.map(a => a._id);

    const attempts = await this.attemptModel.find({
      studentId: { $in: userIds },
      assessmentId: { $in: assessmentIds },
      status: AttemptStatus.COMPLETED
    });

    const userScores = new Map<string, { total: number, max: number }>();
    
    for (const attempt of attempts) {
       const uId = attempt.studentId.toString();
       if (!userScores.has(uId)) userScores.set(uId, { total: 0, max: 0 });
       
       const entry = userScores.get(uId)!;
       entry.total += attempt.score || 0;
       entry.max += attempt.maxScore || 1;
    }

    const leaderboard: any[] = users.map(u => {
       const scoreData = userScores.get(u._id.toString()) || { total: 0, max: 1 };
       const gradeOver10 = scoreData.max > 0 ? (scoreData.total / scoreData.max) * 10 : 0;
       
       // Process avatar to use relative path if it's just a filename
       let avatarUrl = u.avatar || 'assets/images/user/user1.jpg';
       if (!avatarUrl.startsWith('http') && !avatarUrl.startsWith('assets/')) {
         avatarUrl = 'assets/images/user/' + avatarUrl;
       }

       return {
         id: u._id.toString(),
         name: u.name,
         avatar: avatarUrl,
         score: Math.round(gradeOver10 * 10) / 10,
         badges: []
       };
    });

    leaderboard.sort((a, b) => b.score - a.score);

    leaderboard.forEach((item, index) => {
      item.rank = index + 1;
      if (index === 0) item.badges = ['star', 'emoji_events'];
      else if (index === 1) item.badges = ['trending_up'];
    });

    return leaderboard.slice(0, 5);
  }

  async getStudentHistory(studentId: string): Promise<any[]> {
    const attempts = await this.attemptModel.find({
      studentId: new Types.ObjectId(studentId),
      status: AttemptStatus.COMPLETED,
      isArchived: { $ne: true }
    })
    .sort({ endTime: -1 })
    .populate({
      path: 'assessmentId',
      select: 'title topicId flashcardUsages flashcardsTimeLimitMinutes',
      populate: {
        path: 'topicId',
        select: 'name'
      }
    })
    .lean()
    .exec();

    const processedAttempts = attempts.map((attempt: any) => {
      const assessment = attempt.assessmentId;
      const usage = assessment?.flashcardUsages?.find((u: any) => u.studentId.toString() === studentId.toString());
      return {
        ...attempt,
        usedFlashcards: !!usage,
        flashcardsTimeSeconds: usage ? usage.timeSpentSeconds : 0,
        flashcardsTimeLimitMinutes: assessment?.flashcardsTimeLimitMinutes || 0
      };
    });

    const bestAttemptsMap = new Map<string, any>();
    for (const attempt of processedAttempts) {
      const assessId = attempt.assessmentId?._id?.toString() || attempt.assessmentId?.toString();
      if (!assessId) continue;
      
      if (!bestAttemptsMap.has(assessId)) {
        bestAttemptsMap.set(assessId, attempt);
      } else {
        const existing = bestAttemptsMap.get(assessId);
        const currentScore = attempt.score / (attempt.maxScore || 1);
        const existingScore = existing.score / (existing.maxScore || 1);
        if (currentScore > existingScore) {
          bestAttemptsMap.set(assessId, attempt);
        }
      }
    }

    return Array.from(bestAttemptsMap.values()).sort((a, b) => {
      return new Date(b.endTime).getTime() - new Date(a.endTime).getTime();
    });
  }

  /**
   * Historial de un alumno visto por personal docente/administrativo.
   *
   * `requester` llega del JWT. ADMIN y SUPERADMIN ven cualquier alumno; un
   * TEACHER solo los de grupos asignados a su perfil Teacher. Sin este chequeo
   * cualquier docente podía leer el historial de cualquier alumno con solo
   * conocer el ID.
   */
  async getStudentHistoryByProfileId(
    studentProfileId: string,
    requester: { username: string; roles: any[] },
  ): Promise<any[]> {
    const StudentModel = this.connection.model('Student');
    const UserModel = this.connection.model('User');

    // Un ID mal formado haría explotar findById con CastError → 500.
    if (!Types.ObjectId.isValid(studentProfileId)) {
      throw new NotFoundException('Student profile not found');
    }

    const student = await StudentModel.findById(studentProfileId).exec();
    if (!student) throw new NotFoundException('Student profile not found');

    const roles: string[] = (requester?.roles ?? []).map((r: any) => r.name ?? r);
    const isStaff = roles.includes('ADMIN') || roles.includes('SUPERADMIN');
    if (!isStaff) {
      await this.assertTeacherOwnsGroup(student.groupId, requester?.username);
    }

    const user = await UserModel.findOne({ username: student.identifier }).exec();
    if (!user) {
      return [];
    }

    return this.getStudentHistory(user._id.toString());
  }

  /**
   * El vínculo docente↔alumno es Student.groupId → Group.teacher → Teacher,
   * y el Teacher se resuelve por `identifier === username` (mismo criterio que
   * GroupsService.findAll). Se responde 403 tanto si el alumno no tiene grupo
   * como si el grupo es de otro docente: no se distingue para no filtrar
   * información sobre alumnos ajenos.
   */
  private async assertTeacherOwnsGroup(groupId: any, username?: string): Promise<void> {
    const forbidden = new ForbiddenException('No tenés acceso a los datos de este estudiante');
    if (!groupId || !username) throw forbidden;

    const TeacherModel = this.connection.model('Teacher');
    const GroupModel = this.connection.model('Group');

    const teacher = await TeacherModel.findOne({ identifier: username }).select('_id').lean().exec();
    if (!teacher) throw forbidden;

    const owns = await GroupModel.exists({ _id: groupId, teacher: (teacher as any)._id });
    if (!owns) throw forbidden;
  }

  async getAttemptsByAssessment(assessmentId: string, studentId: string): Promise<AssessmentAttempt[]> {
    return this.attemptModel.find({ 
      assessmentId: new Types.ObjectId(assessmentId),
      studentId: new Types.ObjectId(studentId),
      isArchived: { $ne: true }
    }).sort({ createdAt: -1 }).exec();
  }

  async removeAllForStudent(studentId: string): Promise<any> {
    return this.attemptModel.deleteMany({ studentId: new Types.ObjectId(studentId) }).exec();
  }

  async getAttemptDetails(attemptId: string, studentId: string): Promise<any> {
    const attempt = await this.attemptModel.findOne({ _id: attemptId, studentId: new Types.ObjectId(studentId) }).populate('assessmentId').populate('studentId', 'name username email');
    if (!attempt) throw new NotFoundException('Attempt not found');
    const sanitized = this.sanitizeAttempt(attempt);
    return {
      ...sanitized,
      serverTime: new Date().toISOString()
    };
  }

  /**
   * Detalle de un intento (con respuestas) para personal no-alumno.
   *
   * ADMIN/SUPERADMIN ven cualquiera. Un TEACHER ve el intento si el examen es
   * suyo O si el alumno está en uno de sus grupos — lo segundo es necesario
   * porque el diálogo de progreso del web lista exámenes de otros docentes.
   */
  async getAttemptDetailsForTeacher(
    attemptId: string,
    requester: { userId: string; username: string; roles: any[] },
  ): Promise<any> {
    if (!Types.ObjectId.isValid(attemptId)) throw new NotFoundException('Attempt not found');

    const attempt = await this.attemptModel.findById(attemptId).populate('assessmentId').populate('studentId', 'name username email');
    if (!attempt) throw new NotFoundException('Attempt not found');

    await this.assertCanManageAttempt(attempt, requester);

    return this.sanitizeAttempt(attempt);
  }

  /**
   * Espera el intento con `assessmentId` y `studentId` populados.
   * ADMIN/SUPERADMIN pasan siempre; un TEACHER si el examen es suyo o si el
   * alumno está en uno de sus grupos.
   */
  private async assertCanManageAttempt(
    attempt: any,
    requester: { userId: string; username: string; roles: any[] },
  ): Promise<void> {
    const roles: string[] = (requester?.roles ?? []).map((r: any) => r.name ?? r);
    const isStaff = roles.includes('ADMIN') || roles.includes('SUPERADMIN');
    if (isStaff) return;

    const assessment: any = attempt.assessmentId;
    const ownsAssessment = !!assessment?.teacherId && assessment.teacherId.toString() === requester?.userId;
    if (ownsAssessment) return;

    const studentUsername = (attempt.studentId as any)?.username;
    const StudentModel = this.connection.model('Student');
    const profile: any = studentUsername
      ? await StudentModel.findOne({ identifier: studentUsername }).select('groupId').lean().exec()
      : null;
    await this.assertTeacherOwnsGroup(profile?.groupId, requester?.username);
  }

  /**
   * Anula un intento finalizado. Las respuestas se conservan intactas. `grade`
   * es la nota asignada sobre 10; `score` se recalcula proporcional a
   * `maxScore` para que reportes, promedios y "mejor intento" usen la nota
   * vigente. La nota calculada queda en `originalScore`; re-anular solo
   * actualiza motivo y nota (no pisa `originalScore`).
   */
  async annulAttempt(
    attemptId: string,
    reason: string,
    grade: number,
    requester: { userId: string; username: string; roles: any[] },
  ): Promise<any> {
    if (!Types.ObjectId.isValid(attemptId)) throw new NotFoundException('Attempt not found');

    const trimmedReason = (reason ?? '').toString().trim();
    if (!trimmedReason) throw new BadRequestException('El motivo de la anulación es obligatorio');

    const numericGrade = Number(grade);
    if (grade === null || grade === undefined || !Number.isFinite(numericGrade)) {
      throw new BadRequestException('La calificación asignada es obligatoria');
    }

    const attempt = await this.attemptModel.findById(attemptId).populate('assessmentId').populate('studentId', 'name username email');
    if (!attempt) throw new NotFoundException('Attempt not found');

    await this.assertCanManageAttempt(attempt, requester);

    if (attempt.status !== AttemptStatus.COMPLETED) {
      throw new BadRequestException('Solo se pueden anular intentos finalizados');
    }
    if (numericGrade < 0 || numericGrade > 10) {
      throw new BadRequestException('La calificación debe estar entre 0 y 10');
    }

    if (!attempt.isAnnulled) {
      attempt.originalScore = attempt.score;
    }
    attempt.isAnnulled = true;
    attempt.annulmentReason = trimmedReason;
    attempt.annulledGrade = numericGrade;
    attempt.score = (numericGrade / 10) * (attempt.maxScore || 0);
    attempt.annulledAt = new Date();
    if (requester?.userId && Types.ObjectId.isValid(requester.userId)) {
      attempt.annulledBy = new Types.ObjectId(requester.userId);
    }

    await attempt.save();
    return this.sanitizeAttempt(attempt);
  }

  /** Revierte una anulación: restaura la nota calculada y limpia los datos. */
  async unannulAttempt(
    attemptId: string,
    requester: { userId: string; username: string; roles: any[] },
  ): Promise<any> {
    if (!Types.ObjectId.isValid(attemptId)) throw new NotFoundException('Attempt not found');

    const attempt = await this.attemptModel.findById(attemptId).populate('assessmentId').populate('studentId', 'name username email');
    if (!attempt) throw new NotFoundException('Attempt not found');

    await this.assertCanManageAttempt(attempt, requester);

    if (!attempt.isAnnulled) throw new BadRequestException('El intento no está anulado');

    attempt.score = attempt.originalScore ?? attempt.score;
    attempt.isAnnulled = false;
    attempt.annulmentReason = undefined;
    attempt.annulledGrade = undefined;
    attempt.originalScore = undefined;
    attempt.annulledAt = undefined;
    attempt.annulledBy = undefined;

    await attempt.save();
    return this.sanitizeAttempt(attempt);
  }

  async getPaperAttemptById(attemptId: string): Promise<AssessmentAttempt> {
    const attempt = await this.attemptModel.findOne({ 
      _id: attemptId, 
      source: AttemptSource.PAPER 
    }).populate('assessmentId').populate('studentId', 'name username email');
    
    if (!attempt) throw new NotFoundException('Paper attempt not found');
    return attempt;
  }

  async archiveAttempt(attemptId: string): Promise<AssessmentAttempt> {
    const attempt = await this.attemptModel.findById(attemptId);
    if (!attempt) throw new NotFoundException('Attempt not found');
    
    attempt.isArchived = true;
    return attempt.save();
  }

  async getArchivedAttempts(assessmentId: string): Promise<AssessmentAttempt[]> {
    return this.attemptModel.find({ 
      assessmentId: new Types.ObjectId(assessmentId),
      isArchived: true
    }).populate('studentId', 'name username email group').sort({ createdAt: -1 }).exec();
  }
}
