import { DiplomUser } from './diplom-user.model'

export function isLecturerMode(user: DiplomUser): boolean {
  if (!user.IsLecturer) return false
  if (!user.IsSecretary) return true
  if (!user.IsLecturerHasGraduateStudents) return false
  return localStorage.getItem('toggle') !== 'false'
}
