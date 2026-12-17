
import { Component, ElementRef, Inject, OnInit, OnDestroy, ViewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { District } from '../../../../core/models/district.model';
import { School } from '../../../../core/models/school.model';
import { GradeChangeImpact, OtherTeacherResults, Student, StudentForCreation } from '../../../../core/models/student.model';
import { Teacher } from '../../../../core/models/teacher.model';
import { DistrictService } from '../../../districts/services/district.service';
import { SchoolService } from '../../../schools/services/school.service';
import { TeacherService } from '../../../teachers/services/teacher.service';
import { StudentService } from '../../services/student.service';
import { FilterParams } from '../../../../core/models/filterParams.model';
import { ResponseHandlerUtil } from '../../../../core/utils/response-handler.util';
import { IdUtil } from '../../../../core/utils/id.util';
import { InputComponent } from '../../../../shared/components/ui/form-controls/input/input.component';
import { ModalComponent, ModalButton } from '../../../../shared/components/ui/modal/modal.component';
import { SelectComponent, SelectOption } from '../../../../shared/components/ui/form-controls/select/select.component';
import { Subject, of, switchMap, takeUntil } from 'rxjs';

@Component({
    selector: 'app-student-editing',
    imports: [
    FormsModule,
    InputComponent,
    ModalComponent,
    SelectComponent
],
    templateUrl: './student-editing-dialog.component.html',
    styleUrl: './student-editing-dialog.component.scss'
})
export class StudentEditingDialogComponent implements OnInit, OnDestroy {
    districts: District[] = [];
    schools: School[] = [];
    teachers: Teacher[] = [];
    grades: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    selectedDistrict: District | null = null;
    selectedSchool: School | null = null;
    selectedTeacher: Teacher | null = null;

    // The rating points of a result belong to the teacher it was earned with. When the teacher changes, only the
    // admin knows whether the student really moved (points stay) or the code had been wrong (points must follow):
    // null = not answered yet, saving is refused until it is.
    moveResults: boolean | null = null;
    private saveAttempted = false;
    @ViewChild('moveResultsBlock') private moveResultsBlock?: ElementRef<HTMLElement>;
    // Results of this year that already count for another teacher, e.g. after a code corrected earlier.
    otherTeacherResults: OtherTeacherResults[] = [];
    private originalTeacherCode: number | null = null;
    // This year's results take the card grade (backend 050): a changed grade rewrites them too, the dialog says so first.
    gradeImpact: GradeChangeImpact | null = null;
    private originalGrade: number | null = null;
    private gradeChange$ = new Subject<number>();

    private destroy$ = new Subject<void>();

    constructor(
        public dialogRef: DialogRef<{ action: 'save' | 'delete', data?: (Student | StudentForCreation) & { moveResults?: boolean } } | undefined>,
        @Inject(DIALOG_DATA) public data: { student: Student | StudentForCreation, isEditing: boolean, canDelete?: boolean },
        private districtService: DistrictService,
        private schoolService: SchoolService,
        private teacherService: TeacherService,
        private studentService: StudentService
    ) { }

    get modalTitle(): string {
        return this.data.isEditing ? 'Şagirdin redaktə edilməsi' : 'Yeni şagird əlavə et';
    }

    get modalSubtitle(): string {
        return 'Şagirdin məlumatlarını daxil edin';
    }

    get isValid(): boolean {
        return !!(
            this.data.student.code &&
            this.data.student.fullname?.trim() &&
            this.data.student.district &&
            this.data.student.school &&
            this.data.student.teacher &&
            this.data.student.grade &&
            !this.gradeImpact?.error
        );
    }

    get showMoveResultsError(): boolean {
        return this.saveAttempted && this.moveResults === null;
    }

    /** The first 7 digits of the code are the teacher's code, whichever of the two fields was edited. */
    get isTeacherChanged(): boolean {
        return this.data.isEditing
            && this.originalTeacherCode !== null
            && Math.floor(Number(this.data.student.code) / 1000) !== this.originalTeacherCode;
    }

    /** From "teacher unknown yet" (teacher code ...99) to a real one: the server moves the points itself, nothing to ask. */
    get leavesUnknownTeacher(): boolean {
        return this.isTeacherChanged
            && this.originalTeacherCode! % 100 === 99
            && Math.floor(Number(this.data.student.code) / 1000) % 100 !== 99;
    }

    get districtOptions(): SelectOption[] {
        return this.districts.map(district => ({
            value: district.id,
            label: district.name
        }));
    }

    get schoolOptions(): SelectOption[] {
        return this.schools.map(school => ({
            value: school.id,
            label: school.name
        }));
    }

    get teacherOptions(): SelectOption[] {
        return this.teachers.map(teacher => ({
            value: teacher.id,
            label: teacher.fullname
        }));
    }

    // 'unknown' is a UI-only sentinel for gender = null (the select treats null as "no selection").
    readonly genderOptions: SelectOption[] = [
        { value: 'm', label: 'Oğlan' },
        { value: 'f', label: 'Qız' },
        { value: 'unknown', label: 'Bilinmir' }
    ];

    get genderValue(): string {
        return this.data.student.gender ?? 'unknown';
    }

    set genderValue(value: string) {
        this.data.student.gender = value === 'm' || value === 'f' ? value : null;
    }

    get gradeOptions(): SelectOption[] {
        return this.grades.map(grade => ({
            value: grade,
            label: grade.toString()
        }));
    }

    // DUZELISLER_2026-09-29 п.2c: код теперь единое редактируемое поле «İş nömrəsi» (без отдельно
    // заблокированного префикса учителя) — сервер сам переводит ученика к учителю, чьему коду
    // соответствует новый префикс (student.usecase.ts updateStudent, DUZELISLER_2026-09-29 п.2а).
    get codeEditHint(): string {
        return 'Kodun ilk 7 rəqəmi layihə müəlliminin kodudur. Onu dəyişsəniz, şagird həmin kodlu layihə müəlliminə keçiriləcək.';
    }

    get selectedDistrictId(): string | number {
        return this.data.student.district?.id || '';
    }

    set selectedDistrictId(districtId: string | number) {
        this.selectedDistrict = this.districts.find(d => IdUtil.equals(d.id, districtId)) || null;
        this.onDistrictSelectChanged();
    }

    get selectedSchoolId(): string | number {
        return this.data.student.school?.id || '';
    }

    set selectedSchoolId(schoolId: string | number) {
        this.selectedSchool = this.schools.find(s => IdUtil.equals(s.id, schoolId)) || null;
        this.onSchoolSelectChanged();
    }

    get selectedTeacherId(): string | number {
        return this.data.student.teacher?.id || '';
    }

    set selectedTeacherId(teacherId: string | number) {
        this.selectedTeacher = this.teachers.find(t => IdUtil.equals(t.id, teacherId)) || null;
        this.onTeacherSelectChanged();
    }

    get modalButtons(): ModalButton[] {
        const buttons: ModalButton[] = [
            {
                label: 'Ləğv et',
                variant: 'outline',
                action: () => this.onClose()
            },
            {
                label: 'Yadda saxla',
                variant: 'primary',
                disabled: !this.isValid,
                action: () => this.onSave()
            }
        ];

        // Добавляем кнопку удаления только при редактировании и если есть права
        if (this.data.isEditing && this.data.canDelete) {
            buttons.splice(1, 0, {
                label: 'Sil',
                variant: 'danger',
                action: () => this.onDelete()
            });
        }

        return buttons;
    }

    ngOnInit(): void {
        this.loadDistricts();
        if (this.data.isEditing) {
            const student = this.data.student as Student;
            this.originalTeacherCode = student.teacher?.code ?? null;
            this.originalGrade = student.grade ?? null;
            this.gradeChange$
                .pipe(
                    switchMap((grade) => grade === this.originalGrade ? of(null) : this.studentService.getGradeChangeImpact(student.id, grade)),
                    takeUntil(this.destroy$)
                )
                .subscribe({
                    next: (impact) => this.gradeImpact = impact,
                    error: (error) => console.error('error', error)
                });
            this.studentService.getOtherTeacherResults(student.id)
                .pipe(takeUntil(this.destroy$))
                .subscribe({
                    next: (results) => this.otherTeacherResults = results ?? [],
                    error: (error) => console.error('error', error)
                });
        } else {
            this.data.student = {
                code: 0,
                fullname: '',
                grade: 5
            };
        }
    }

    loadDistricts(): void {
        const params: FilterParams = {
            page: 1,
            size: 1000,
            sortColumn: 'name',
            sortDirection: 'asc'
        }

        this.districtService.getDistricts(params)
            .pipe(takeUntil(this.destroy$))
            .subscribe({
                next: (response) => {
                    this.districts = ResponseHandlerUtil.extractData<District[]>(response);
                    this.selectedDistrict = this.districts.find(d => IdUtil.equals(d.id, this.data.student.district?.id)) || null;
                    if (this.selectedDistrict) {
                        this.loadSchools(); // Загружаем школы только если район есть
                    }
                },
                error: (error) => {
                    console.error('error', error);
                }
            });
    }

    loadSchools(): void {
        this.schoolService.getSchoolsForFilter({ districtIds: this.selectedDistrict?.id !== undefined ? String(this.selectedDistrict.id) : undefined })
            .pipe(takeUntil(this.destroy$))
            .subscribe({
                next: (response) => {
                    this.schools = ResponseHandlerUtil.extractData<School[]>(response);
                    this.selectedSchool = this.schools.find(s => IdUtil.equals(s.id, this.data.student.school?.id)) || null;
                    if (this.selectedSchool) {
                        this.loadTeachers(); // Загружаем учителей только если школа есть
                    }
                },
                error: (error) => {
                    console.error('error', error);
                }
            });
    }

    loadTeachers(): void {
        this.teacherService.getTeachersForFilter({ schoolIds: this.selectedSchool?.id !== undefined ? String(this.selectedSchool.id) : undefined })
            .pipe(takeUntil(this.destroy$))
            .subscribe({
                next: (response) => {
                    this.teachers = ResponseHandlerUtil.extractData<Teacher[]>(response);
                    this.selectedTeacher = this.teachers.find(t => IdUtil.equals(t.id, this.data.student.teacher?.id)) || null;
                },
                error: (error) => {
                    console.error('error', error);
                }
            });
    }

    onDistrictSelectChanged(): void {
        this.selectedSchool = null;
        this.selectedTeacher = null;
        this.loadSchools();
    }

    onSchoolSelectChanged(): void {
        this.selectedTeacher = null;
        this.loadTeachers();
    }

    onTeacherSelectChanged(): void {
        this.data.student.district = this.selectedDistrict as District;
        this.data.student.school = this.selectedSchool as School;
        this.data.student.teacher = this.selectedTeacher as Teacher;

        // DUZELISLER_2026-09-29 п.2c: при редактировании выбор другого учителя в диалоге должен
        // сразу показать админу итоговый код (сервер всё равно перебазирует его сам, см. 2a) —
        // без этого поле кода молча оставалось со старым префиксом до сохранения.
        if (this.data.isEditing && this.selectedTeacher && this.data.student.code) {
            this.data.student.code = this.selectedTeacher.code * 1000 + (this.data.student.code % 1000);
        }
    }

    onGradeChanged(grade: number): void {
        this.gradeImpact = null;
        if (this.data.isEditing && grade) this.gradeChange$.next(Number(grade));
    }

    onSave(): void {
        if (this.isTeacherChanged && !this.leavesUnknownTeacher && this.moveResults === null) {
            this.saveAttempted = true;
            this.moveResultsBlock?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        const moveResults = this.moveResults === true && (this.isTeacherChanged || this.otherTeacherResults.length > 0);
        this.dialogRef.close({ action: 'save', data: { ...this.data.student, ...(moveResults && { moveResults }) } });
    }

    onDelete(): void {
        this.dialogRef.close({ action: 'delete' });
    }

    onClose(): void {
        this.dialogRef.close();
    }

    ngOnDestroy(): void {
        this.destroy$.next();
        this.destroy$.complete();
    }

    onModalClose(): void {
        this.onClose();
    }
}
