import { registerPatient, type Address, type Doctor, type Id, type Patient, type Repositories, type Sex } from "@mgpl-diagnostics/db-kit";
import type { Actor } from "../graphql/context";
import { clean, mustOwn, owned, properName } from "./util";

export interface RegisterPatientInput {
  branchId: Id;
  title?: string | null;
  name: string;
  sex: Sex;
  dob?: Date | null;
  ageYears?: number | null;
  phone?: string | null;
  email?: string | null;
  address?: Address | null;
}

export interface DoctorInput {
  name: string;
  qualification?: string | null;
  phone?: string | null;
  clinic?: string | null;
  active?: boolean | null;
}

/** Patients (UHID per organisation) and referring doctors. */
export class PatientService {
  constructor(private readonly repos: Repositories) {}

  async get(actor: Actor, id: Id): Promise<Patient | null> {
    return owned(await this.repos.patients.get(id), actor.orgId);
  }

  search(actor: Actor, text: string, limit: number) {
    return this.repos.patients.search(actor.orgId, text, limit);
  }

  /** A search when there is text, otherwise every patient, newest registration first; both paged by offset. */
  async list(actor: Actor, q: { search?: string | null; limit: number; offset: number }): Promise<Patient[]> {
    const text = q.search?.trim() ?? "";
    // Search results are ranked in memory by the repository, so their offset is bounded.
    if (text) return (await this.repos.patients.search(actor.orgId, text, q.limit + Math.min(q.offset, 1000))).slice(q.offset);
    return this.repos.patients.find({ orgId: actor.orgId }, { sort: { field: "createdAt", dir: "desc" }, limit: q.limit, offset: q.offset });
  }

  async register(actor: Actor, input: RegisterPatientInput) {
    mustOwn(await this.repos.branches.get(input.branchId), actor.orgId, "Branch", input.branchId);
    return registerPatient(this.repos, { ...(clean({ ...input, name: properName(input.name) }) as RegisterPatientInput), orgId: actor.orgId } as never, actor.userId);
  }

  async update(actor: Actor, id: Id, patch: Partial<Omit<RegisterPatientInput, "branchId">>) {
    mustOwn(await this.repos.patients.get(id), actor.orgId, "Patient", id);
    const p = await this.repos.patients.update(id, clean(patch.name != null ? { ...patch, name: properName(patch.name) } : patch) as never);
    await this.repos.audit.log({ orgId: actor.orgId, userId: actor.userId, action: "patient.update", entity: "patient", entityId: id });
    return p!;
  }

  doctors(actor: Actor, activeOnly: boolean): Promise<Doctor[]> {
    return this.repos.doctors.find(activeOnly ? { orgId: actor.orgId, active: true } : { orgId: actor.orgId }, { sort: { field: "name" } });
  }

  async createDoctor(actor: Actor, input: DoctorInput) {
    return this.repos.doctors.create({ ...(clean({ ...input, name: properName(input.name) }) as DoctorInput), orgId: actor.orgId, active: input.active ?? true } as never);
  }

  async updateDoctor(actor: Actor, id: Id, patch: Partial<DoctorInput>) {
    mustOwn(await this.repos.doctors.get(id), actor.orgId, "Doctor", id);
    return (await this.repos.doctors.update(id, clean(patch.name != null ? { ...patch, name: properName(patch.name) } : patch) as never))!;
  }
}
