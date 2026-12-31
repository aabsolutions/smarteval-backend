import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'net';
import { io, Socket } from 'socket.io-client';
import { UsersService } from '../users/users.service';
import { LiveQuizGateway } from './live-quiz.gateway';
import { LiveQuiz, LiveQuizStatus } from './schemas/live-quiz.schema';

const QUIZ_ID = 'quiz-1';
const TEACHER_ID = 'teacher-1';
const STUDENT_ID = 'student-1';

/**
 * Sockets reales a propósito: los bugs que cubre este archivo dependen de las
 * rooms y del Namespace que inyecta Nest, y un `server` mockeado los oculta.
 */
describe('LiveQuizGateway', () => {
  let app: INestApplication;
  let url: string;
  let quiz: any;
  let clients: Socket[];

  const waitFor = (socket: Socket, event: string) =>
    new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No llegó el evento ${event}`)), 2000);
      socket.once(event, (data) => {
        clearTimeout(timer);
        resolve(data);
      });
    });

  const connect = async (userId: string) => {
    const socket = io(`${url}/live-quiz`, {
      auth: { token: userId },
      transports: ['websocket'],
      forceNew: true,
    });
    clients.push(socket);
    await waitFor(socket, 'connect');
    return socket;
  };

  const openLobbyWithStudent = async () => {
    const teacher = await connect(TEACHER_ID);
    const opened = waitFor(teacher, 'lobby:opened');
    teacher.emit('teacher:open-lobby', { quizId: QUIZ_ID });
    await opened;

    const student = await connect(STUDENT_ID);
    const joined = waitFor(student, 'lobby:joined');
    student.emit('student:join', { pin: '123456' });
    await joined;

    return { teacher, student };
  };

  beforeEach(async () => {
    clients = [];
    quiz = {
      _id: QUIZ_ID,
      title: 'Capitales',
      pin: '123456',
      teacherId: TEACHER_ID,
      status: LiveQuizStatus.DRAFT,
      currentQuestionIndex: 0,
      participants: [],
      answers: [],
      questions: [
        {
          type: 'single-choice',
          statement: '¿Capital de Francia?',
          options: ['París', 'Roma'],
          correctAnswers: ['París'],
          points: 1,
          timeLimitSeconds: 30,
        },
      ],
      save: jest.fn().mockResolvedValue(undefined),
    };

    const model = {
      findById: jest.fn(async () => quiz),
      findOne: jest.fn(async () => quiz),
      findOneAndUpdate: jest.fn(async (_filter: any, update: any) => {
        quiz.participants.push(update.$push.participants);
        return quiz;
      }),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        LiveQuizGateway,
        { provide: getModelToken(LiveQuiz.name), useValue: model },
        {
          provide: JwtService,
          useValue: { verify: (token: string) => ({ sub: token, username: token, roles: [] }) },
        },
        { provide: UsersService, useValue: { findById: async () => ({ name: 'Ana' }) } },
      ],
    }).compile();

    app = moduleRef.createNestApplication({ logger: false });
    app.useWebSocketAdapter(new IoAdapter(app));
    await app.listen(0);
    url = `http://localhost:${(app.getHttpServer().address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    (app.get(LiveQuizGateway) as any).cancelTimer(QUIZ_ID);
    clients.forEach((client) => client.disconnect());
    await app.close();
  });

  it('envía las respuestas correctas al docente y nunca al alumno', async () => {
    const { teacher, student } = await openLobbyWithStudent();
    const received: any[] = [];
    student.onAny((event, data) => received.push({ event, data }));

    const projected = waitFor(teacher, 'quiz:question-projected');
    const question = waitFor(student, 'quiz:question');
    // El countdown se emite después de la pregunta: si llegó, todo lo anterior también.
    const countdown = waitFor(student, 'quiz:countdown');
    teacher.emit('teacher:start-quiz', { quizId: QUIZ_ID });

    expect((await projected).question.correctAnswers).toEqual(['París']);
    expect((await question).question.statement).toBe('¿Capital de Francia?');
    await countdown;

    expect(JSON.stringify(received)).not.toContain('correctAnswers');
  });

  it('al expulsar a un alumno lo saca de la sala y avisa al docente', async () => {
    const { teacher, student } = await openLobbyWithStudent();

    const kicked = waitFor(student, 'quiz:kicked');
    const left = waitFor(teacher, 'lobby:student-left');
    teacher.emit('teacher:kick-student', { quizId: QUIZ_ID, studentUserId: STUDENT_ID });

    await kicked;
    expect(await left).toEqual({ userId: STUDENT_ID, totalParticipants: 0 });

    const received: string[] = [];
    student.onAny((event) => received.push(event));
    const countdown = waitFor(teacher, 'quiz:countdown');
    teacher.emit('teacher:start-quiz', { quizId: QUIZ_ID });
    await countdown;

    expect(received).toEqual([]);
  });
});
