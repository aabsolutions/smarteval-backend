import { Injectable, NotFoundException, ConflictException, BadRequestException, ForbiddenException } from '@nestjs/common';
import { InjectModel, InjectConnection } from '@nestjs/mongoose';
import { Model, Types, Connection } from 'mongoose';
import { CreateStudentDto } from './dto/create-student.dto';
import { UpdateStudentDto } from './dto/update-student.dto';
import { Student } from './schemas/student.schema';
import { UsersService } from '../users/users.service';

import { NotificationsService } from '../notifications/notifications.service';
import { AssessmentAttemptsService } from '../assessment-attempts/assessment-attempts.service';

@Injectable()
export class StudentsService {
  constructor(
    @InjectModel(Student.name) private studentModel: Model<Student>,
    private usersService: UsersService,
    private notificationsService: NotificationsService,
    private assessmentAttemptsService: AssessmentAttemptsService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async create(createStudentDto: CreateStudentDto): Promise<Student> {
    // Si el email viene vacío, lo eliminamos completamente para evitar error de índice único en MongoDB
    if (!createStudentDto.email || createStudentDto.email.trim() === '') {
      delete createStudentDto.email;
    }

    const query: any[] = [{ identifier: createStudentDto.identifier }];
    if (createStudentDto.email) {
      query.push({ email: createStudentDto.email });
    }

    const existing = await this.studentModel.findOne({
      $or: query,
    });

    if (existing) {
      throw new ConflictException('Ya existe un estudiante con ese identificador o email');
    }

    const existingUser = await this.usersService.findByUsername(createStudentDto.identifier);
    if (existingUser) {
      throw new ConflictException('Ya existe un usuario con esa cédula en el sistema de acceso');
    }

    if (!createStudentDto.password) {
      throw new ConflictException('La contraseña es requerida para el alta inicial del estudiante');
    }

    const userData: any = {
      username: createStudentDto.identifier,
      password: createStudentDto.password,
      name: createStudentDto.name,
      roles: [{ name: 'STUDENT', priority: 3 }],
      permissions: ['canRead'],
      avatar: 'student.jpg',
    };

    if (createStudentDto.email) {
      userData.email = createStudentDto.email;
    }

    const newUser = await this.usersService.create(userData);

    // Prevent saving plain text password in the student collection
    const { password, ...studentData } = createStudentDto;
    const createdStudent = new this.studentModel(studentData);
    await createdStudent.save();

    // Enviar notificación in-app de bienvenida
    await this.notificationsService.create(
      newUser._id.toString(),
      '¡Bienvenido a la Plataforma!',
      `Hola ${createStudentDto.name}. Tu usuario de acceso es tu cédula/código y tu contraseña es la que te ha asignado el administrador.`,
      'INFO'
    );

    return createdStudent;
  }

  async findAll(): Promise<Student[]> {
    return this.studentModel.find().populate({ path: 'groupId', select: 'name institution nivel', populate: { path: 'institution', select: 'name' } }).sort({ name: 1 }).exec();
  }

  /**
   * Listado visto desde un endpoint. ADMIN/SUPERADMIN ven todo; un TEACHER
   * solo los alumnos de los grupos asignados a su perfil Teacher. Antes
   * cualquier docente recibía el padrón completo de la plataforma.
   */
  async findAllForRequester(requester: { username: string; roles: any[] }): Promise<Student[]> {
    if (this.isStaff(requester)) return this.findAll();

    const groupIds = await this.teacherGroupIds(requester?.username);
    if (groupIds.length === 0) return [];

    return this.studentModel
      .find({ groupId: { $in: groupIds } })
      .populate({ path: 'groupId', select: 'name institution nivel', populate: { path: 'institution', select: 'name' } })
      .sort({ name: 1 })
      .exec();
  }

  /** Mismo criterio que findAllForRequester, para un solo alumno. */
  async findOneForRequester(id: string, requester: { username: string; roles: any[] }): Promise<Student> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException(`Estudiante con ID ${id} no encontrado`);
    }
    const student = await this.findOne(id);
    if (this.isStaff(requester)) return student;

    const groupIds = await this.teacherGroupIds(requester?.username);
    // groupId viene poblado por findOne: se compara contra su _id.
    const studentGroupId = (student.groupId as any)?._id?.toString() ?? student.groupId?.toString();
    if (!studentGroupId || !groupIds.some((g) => g.toString() === studentGroupId)) {
      throw new ForbiddenException('No tenés acceso a los datos de este estudiante');
    }
    return student;
  }

  private isStaff(requester: { roles: any[] }): boolean {
    const roles: string[] = (requester?.roles ?? []).map((r: any) => r.name ?? r);
    return roles.includes('ADMIN') || roles.includes('SUPERADMIN');
  }

  /**
   * Grupos del docente. El vínculo es Teacher.identifier === User.username y
   * Group.teacher → Teacher._id (mismo criterio que GroupsService.findAll).
   */
  private async teacherGroupIds(username?: string): Promise<Types.ObjectId[]> {
    if (!username) return [];
    const teacher: any = await this.connection.model('Teacher').findOne({ identifier: username }).select('_id').lean().exec();
    if (!teacher) return [];
    return this.connection.model('Group').distinct('_id', { teacher: teacher._id }).exec();
  }

  async findOne(id: string): Promise<Student> {
    const student = await this.studentModel.findById(id).populate({ path: 'groupId', select: 'name institution nivel', populate: { path: 'institution', select: 'name' } }).exec();
    if (!student) {
      throw new NotFoundException(`Estudiante con ID ${id} no encontrado`);
    }
    return student;
  }

  async findByIdentifier(identifier: string): Promise<Student> {
    return this.studentModel.findOne({ identifier }).populate({ path: 'groupId', select: 'name institution nivel', populate: { path: 'institution', select: 'name' } }).exec();
  }

  async findByIdentifiers(identifiers: string[]): Promise<Student[]> {
    return this.studentModel.find({ identifier: { $in: identifiers } }).populate({ path: 'groupId', select: 'name institution nivel', populate: { path: 'institution', select: 'name' } }).exec();
  }



  async update(id: string, updateStudentDto: UpdateStudentDto): Promise<Student> {
    const student = await this.studentModel.findById(id).exec();
    if (!student) {
      throw new NotFoundException(`Estudiante con ID ${id} no encontrado`);
    }

    const oldIdentifier = student.identifier;

    // La contraseña vive SOLO en User, hasheada. Antes viajaba en el $set y
    // Mongoose la descartaba en silencio (Student no la declara y el schema es
    // strict), así que el User seguía con la clave vieja: el form de edición
    // del web decía "actualizado" y el alumno no podía entrar con la nueva.
    const { password, ...profileData } = updateStudentDto;

    const query: any = { $set: { ...profileData } };
    
    if (updateStudentDto.email === '') {
      delete query.$set.email;
      query.$unset = { email: 1 };
    }
    
    const updatedStudent = await this.studentModel
      .findByIdAndUpdate(id, query, { new: true })
      .exec();

    // Sincronizar el acceso: identifier → username y, si vino, la nueva clave
    // (users.service#update la hashea).
    const userChanges: any = {};
    if (updateStudentDto.identifier && updateStudentDto.identifier !== oldIdentifier) {
      userChanges.username = updateStudentDto.identifier;
    }
    if (password && password.trim() !== '') {
      userChanges.password = password;
    }
    // User.name es el que muestran el login, el perfil y las notificaciones.
    // La sync User → Student ya existía (users.service#update); faltaba esta.
    if (profileData.name && profileData.name !== student.name) {
      userChanges.name = profileData.name;
    }
    if (Object.keys(userChanges).length > 0) {
      const user = await this.usersService.findByUsername(oldIdentifier);
      if (user) {
        await this.usersService.update(user._id.toString(), userChanges);
      }
    }

    return updatedStudent;
  }

  async remove(id: string): Promise<Student> {
    const deletedStudent = await this.studentModel.findByIdAndDelete(id).exec();
    if (!deletedStudent) {
      throw new NotFoundException(`Estudiante con ID ${id} no encontrado`);
    }

    // Al eliminar el estudiante, intentamos eliminar su usuario de acceso y sus rastros
    const user = await this.usersService.findByUsername(deletedStudent.identifier);
    if (user) {
      const userIdStr = user._id.toString();
      
      // Limpiar rastros (borrado en cascada)
      await this.assessmentAttemptsService.removeAllForStudent(userIdStr);
      await this.notificationsService.removeAllForUser(userIdStr);
      
      // Eliminar el usuario en sí
      await this.usersService.delete(userIdStr);
    }

    return deletedStudent;
  }

  async createBulk(createStudentDtos: CreateStudentDto[]): Promise<Student[]> {
    if (!createStudentDtos || createStudentDtos.length === 0) {
      throw new BadRequestException('No se proporcionaron estudiantes para crear');
    }

    const createdStudents: Student[] = [];
    const errors: string[] = [];

    for (const [index, dto] of createStudentDtos.entries()) {
      try {
        if (!dto.password) {
          dto.password = dto.identifier;
        }
        const student = await this.create(dto);
        createdStudents.push(student);
      } catch (error) {
        errors.push(`Error en la fila ${index + 1} (${dto.identifier}): ${error.message}`);
      }
    }

    if (errors.length > 0 && createdStudents.length === 0) {
      throw new BadRequestException(`Fallo la importación masiva:\n${errors.join('\n')}`);
    } else if (errors.length > 0) {
      console.warn(`Se importaron ${createdStudents.length} estudiantes con los siguientes errores:\n${errors.join('\n')}`);
    }

    return createdStudents;
  }

  async getUsersForGroups(groupIds: string[]): Promise<any[]> {
    const students = await this.studentModel.find({ groupId: { $in: groupIds } }).exec();
    const identifiers = students.map(s => s.identifier);
    const users = await this.usersService.findAll(['STUDENT'], 1, 10000);
    return users.data.filter(u => identifiers.includes(u.username));
  }

  async resetPassword(id: string): Promise<any> {
    const student = await this.findOne(id);
    const user = await this.usersService.findByUsername(student.identifier);
    if (!user) {
      throw new NotFoundException('Usuario de acceso no encontrado para este estudiante');
    }
    return this.usersService.resetPassword(user._id.toString());
  }
}
