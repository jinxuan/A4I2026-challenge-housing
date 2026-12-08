"""Tenant Stabilization Brief: the Pydantic contract shared by the agent and the front end.

Matches the "Brief JSON contract" in PLAN.md key for key. Leaf values that may be
missing from the intake or the data are Optional: per agent rule 3, a missing value
is null in the JSON, never a guessed placeholder.
"""
from __future__ import annotations

from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class _M(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Notice(_M):
    type: Optional[str] = None  # rent_demand | petition | other | None
    served_on: Optional[str] = None
    days_given: Optional[int] = None
    rent_owed_usd: Optional[float] = None


class Household(_M):
    children: Optional[int] = None
    income_band: Literal["le_200_fpl", "gt_200_fpl", "unknown"] = "unknown"
    residential: Optional[bool] = True


class Urgency(_M):
    score: int = 0
    reasons: list[str] = Field(default_factory=list)


class Intake(_M):
    summary: str = ""
    block_address: Optional[str] = None
    census_tract_geoid: Optional[str] = None
    borough: Optional[str] = None
    hearing_at: Optional[str] = None
    hearing_in_hours: Optional[float] = None
    notice: Notice = Field(default_factory=Notice)
    hazards: list[str] = Field(default_factory=list)
    household: Household = Field(default_factory=Household)
    urgency: Urgency = Field(default_factory=Urgency)


class ScreeningRow(_M):
    rule: str
    result: Literal["pass", "fail", "unknown"]
    effect: str


class EvidenceRow(_M):
    request_id: str
    block_address: str
    raw_complaint_type: str
    inspection_status: str
    similarity: float
    same_block: bool
    weak: bool
    why_relevant: str


class ExcludedRow(_M):
    request_id: str
    exclusion_reason: str
    similarity: Optional[float] = None


class StrengthInputs(_M):
    eligible_same_block: int = 0
    eligible_same_tract: int = 0
    best_distance: Optional[float] = None


class EvidenceStrength(_M):
    level: Literal["strong", "moderate", "none"]
    rule: str
    inputs: StrengthInputs


class Statute(_M):
    statute_section_id: str
    code_citation: str
    ordinance_title: str
    protection: str
    applies_because: str


class Fund(_M):
    bulletin_id: str
    program_name: str
    administering_agency: str
    status: Literal["eligible", "ineligible", "pending_income", "pending_documents"]
    why: str
    max_usd: Optional[int] = None
    intake_url: Optional[str] = None
    rank: int


class NextSteps(_M):
    days_0_3: list[str] = Field(default_factory=list)
    days_4_14: list[str] = Field(default_factory=list)
    days_15_plus: list[str] = Field(default_factory=list)


class Tract(_M):
    severe_rent_burden_rate: Optional[float] = None
    rent_burden_pctile_in_metro: Optional[float] = None
    annual_filings_modeled: Optional[int] = None
    open_residential_311_count: Optional[int] = None
    silent_distress_flag: Optional[bool] = None
    provenance_note: str = ""


class Fallback(_M):
    needed: bool = False
    draft_311_complaint: str = ""
    photo_checklist: list[str] = Field(default_factory=list)


class TraceStep(_M):
    step: str
    status: Literal["done", "running", "skipped"]
    why: str = ""
    ms: int = 0


class Brief(_M):
    intake: Intake
    screening: list[ScreeningRow] = Field(default_factory=list)
    evidence: list[EvidenceRow] = Field(default_factory=list)
    excluded: list[ExcludedRow] = Field(default_factory=list)
    evidence_strength: EvidenceStrength
    statutes: list[Statute] = Field(default_factory=list)
    funds: list[Fund] = Field(default_factory=list)
    next_steps: NextSteps = Field(default_factory=NextSteps)
    attorney_options: list[str] = Field(default_factory=list)
    tract: Tract = Field(default_factory=Tract)
    equity_note: str = ""
    fallback: Fallback = Field(default_factory=Fallback)
    evidence_boundary: str = ""
    memo_markdown: str = ""
    trace: list[TraceStep] = Field(default_factory=list)
