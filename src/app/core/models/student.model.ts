import { District } from "./district.model";
import { ExamResult } from "./examResult.model";
import { School } from "./school.model";
import { Teacher } from "./teacher.model";
import { ApiResponse } from "./response.model";

export interface StudentResponse {
    data: Student[];
    totalCount: number;
}

// Новый формат с ResponseHandler
export interface StudentApiResponse extends ApiResponse<{ data: Student[], totalCount: number }> {}

export interface RepairingResults {
    message?: string;
    repairedStudents?: string[];
    studentsWithoutDistrict?: string[];
    studentsWithoutSchool?: string[];
    studentsWithoutTeacher?: string[];
    missedDistricts?: number[];
    missedSchools?: number[];
    missedTeachers?: number[];
    failedStudents?: Array<{ code: number, reason: string }>;
    repairedTeachers?: string[];
    teachersWithoutDistrict?: string[];
    teachersWithoutSchool?: string[];
    failedTeachers?: Array<{ code: number, reason: string }>;
    repairedSchools?: string[];
    schoolsWithoutDistrict?: string[];
}

export interface StudentWithResultData {
    data: StudentWithResult;
}

import { YearRating } from './year-rating.model';

export interface Student {
    id: number;
    fullname: string;
    code: number;
    grade: number;
    teacher: Teacher | null;
    school: School | null;
    district: District | null;
    status?: string;
    score?: number;
    averageScore?: number;
    place?: number;
    districtPlace?: number | null;
    filterPlace?: number | null;
    // Stored yearly places (039, all within the grade) — shown in the fullscreen view of /stats.
    averagePlace?: number | null;
    averageDistrictPlace?: number | null;
    schoolPlace?: number | null;
    averageSchoolPlace?: number | null;
    avatarUrl?: string;
    /** 'm' = oğlan, 'f' = qız, null/undefined = bilinmir. Sertifikatın fon variantını seçir. */
    gender?: 'm' | 'f' | null;
    participationCount?: number; // number of exams participated
    ratings?: YearRating[];
    /** Класс ЗА ЗАПРОШЕННЫЙ учебный год (student_grade_history на бэке). Отличие от `grade` —
     *  тот живой (текущий) класс из реестра; за прошлый год их нельзя путать. null = неизвестен. */
    yearGrade?: number | null;
}

/** Current-year results of a student that count for another teacher (GET /students/:id/other-teacher-results). */
/** What a new card grade does to this year's results (GET /students/:id/grade-change-impact). */
export interface GradeChangeImpact {
    /** This year's results whose grade follows the card; 0 when this year's results can't be changed. */
    resultCount: number;
    /** Live certificates issued on those results — they get the new grade too. */
    certificateCount: number;
    /** Set when the server will refuse the change (a result's section doesn't cover the new grade). */
    error: string | null;
}

export interface OtherTeacherResults {
    teacherId: number | null;
    teacherCode: number | null;
    teacherName: string | null;
    count: number;
    points: number;
}

export interface StudentForCreation {
    fullname: string;
    code: number;
    grade: number;
    gender?: 'm' | 'f' | null;
    teacher?: Teacher;
    school?: School;
    district?: District;
}

export interface StudentWithResult {
    id: number;
    fullname: string;
    code: number;
    grade: number;
    teacher: Teacher | null;
    school: School | null;
    district: District | null;
    status: string;
    avatarUrl?: string;
    results: ExamResult[];
}

export interface StudentWithResultResponse extends ApiResponse<StudentWithResult> {}
