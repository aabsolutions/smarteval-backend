import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectModel, InjectConnection } from '@nestjs/mongoose';
import { Model, Connection } from 'mongoose';
import { CreateTeacherDto } from './dto/create-teacher.dto';
import { UpdateTeacherDto } from './dto/update-teacher.dto';
import { Teacher } from './schemas/teacher.schema';
import { UsersService } from '../users/users.service';

@Injectable()
export class TeachersService {
  constructor(
    @InjectModel(Teacher.name) private teacherModel: Model<Teacher>,
    private usersService: UsersService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async create(createTeacherDto: CreateTeacherDto): Promise<Teacher> {
    if (!createTeacherDto.email || createTeacherDto.email.trim() === '') {
      delete createTeacherDto.email;
    }

    const query: any[] = [{ identifier: createTeacherDto.identifier }];
    if (createTeacherDto.email) {
      query.push({ email: createTeacherDto.email });
    }

    const existing = await this.teacherModel.findOne({ $or: query });
    if (existing) {
      throw new ConflictException('Ya existe un docente con ese identificador o email');
    }

    const existingUser = await this.usersService.findByUsername(createTeacherDto.identifier);
    if (existingUser) {
      throw new ConflictException('Ya existe un usuario con esa cédula en el sistema');
    }

    const userData: any = {
      username: createTeacherDto.identifier,
      password: createTeacherDto.password || createTeacherDto.identifier,
      name: createTeacherDto.name,
      roles: [{ name: 'TEACHER', priority: 2 }],
      permissions: ['canRead', 'canEdit', 'canAdd'],
      avatar: 'teacher.jpg',
    };

    if (createTeacherDto.email) {
      userData.email = createTeacherDto.email;
    }

    await this.usersService.create(userData);

    // Prevent saving plain text password in the teacher collection
    const { password, ...teacherData } = createTeacherDto;
    const createdTeacher = new this.teacherModel(teacherData);
    return createdTeacher.save();
  }

  async findAll(): Promise<Teacher[]> {
    return this.teacherModel.find().sort({ name: 1 }).exec();
  }

  async findOne(id: string): Promise<Teacher> {
    const teacher = await this.teacherModel.findById(id).exec();
    if (!teacher) throw new NotFoundException(`Docente con ID ${id} no encontrado`);
    return teacher;
  }

  async update(id: string, updateTeacherDto: UpdateTeacherDto): Promise<Teacher> {
    const teacher = await this.teacherModel.findById(id).exec();
    if (!teacher) throw new NotFoundException(`Docente con ID ${id} no encontrado`);

    const oldIdentifier = teacher.identifier;

    // La contraseña vive SOLO en User, hasheada. En el $set del perfil
    // Mongoose la descartaba en silencio (schema strict): si viene, se aplica
    // al User, que es donde realmente se valida el login.
    const { password, ...profileData } = updateTeacherDto;

    const query: any = { $set: { ...profileData } };
    if (updateTeacherDto.email === '') {
      delete query.$set.email;
      query.$unset = { email: 1 };
    }

    const updatedTeacher = await this.teacherModel.findByIdAndUpdate(id, query, { new: true }).exec();

    const userChanges: any = {};
    if (updateTeacherDto.identifier && updateTeacherDto.identifier !== oldIdentifier) {
      userChanges.username = updateTeacherDto.identifier;
    }
    if (password && password.trim() !== '') {
      userChanges.password = password;
    }
    // User.name es el que muestran el login, el perfil y los exámenes
    // (Assessment puebla teacherId → User.name). La sync inversa ya existía.
    if (profileData.name && profileData.name !== teacher.name) {
      userChanges.name = profileData.name;
    }
    if (Object.keys(userChanges).length > 0) {
      const user = await this.usersService.findByUsername(oldIdentifier);
      if (user) {
        await this.usersService.update(user._id.toString(), userChanges);
      }
    }

    return updatedTeacher;
  }

  async remove(id: string): Promise<Teacher> {
    const deletedTeacher = await this.teacherModel.findByIdAndDelete(id).exec();
    if (!deletedTeacher) throw new NotFoundException(`Docente con ID ${id} no encontrado`);

    // Sin esto los grupos quedaban apuntando a un Teacher inexistente: el
    // populate devolvía null pero el campo seguía "ocupado" en la base.
    // Se accede por connection porque GroupsModule ya importa TeachersModule
    // e inyectar el modelo acá armaría una dependencia circular.
    await this.connection.model('Group').updateMany({ teacher: deletedTeacher._id }, { $set: { teacher: null } }).exec();

    const user = await this.usersService.findByUsername(deletedTeacher.identifier);
    if (user) {
      await this.usersService.delete(user._id.toString());
    }

    return deletedTeacher;
  }

  /** Mismo contrato que StudentsService.resetPassword: la clave vuelve a ser el identifier. */
  async resetPassword(id: string): Promise<any> {
    const teacher = await this.findOne(id);
    const user = await this.usersService.findByUsername(teacher.identifier);
    if (!user) {
      throw new NotFoundException('Usuario de acceso no encontrado para este docente');
    }
    return this.usersService.resetPassword(user._id.toString());
  }
}
