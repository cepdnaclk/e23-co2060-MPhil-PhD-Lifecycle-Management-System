"use client";

import { LoadingStatus, MetricSkeletons, RecordSkeleton, SkeletonHeading } from "@/components/dashboard/dashboard-skeletons";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, BookOpen, FileText } from "lucide-react";

type StudentProfilePayload = {
  id: string;
  userId: string;
  programType: string;
  academicStatus: string;
  enrollmentDate: string | Date;
  user: {
    id: string;
    email: string;
    displayName: string;
  };
  supervisors: Array<{
    userId: string;
    displayName: string;
    email: string;
  }>;
};

function formatDateLabel(value: string | Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function SupervisorStudentProfile({
  studentId,
}: {
  studentId: string;
}) {
  const [student, setStudent] = useState<StudentProfilePayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;

    void (async () => {
      setIsLoading(true);

      try {
        const response = await fetch(`/api/students/${studentId}`, {
          cache: "no-store",
        });
        
        const responseText = await response.text();
        let payload: { error?: string; student?: StudentProfilePayload } = {};

        try {
          payload = JSON.parse(responseText);
        } catch {
          console.error("Failed to parse student profile response:", responseText);
          throw new Error(`Invalid response from server (${response.status}). Please check console logs.`);
        }

        if (!response.ok || !payload.student) {
          throw new Error(payload.error ?? "Unable to load the student profile.");
        }

        if (isMounted) {
          setStudent(payload.student);
          setErrorMessage(null);
        }
      } catch (error) {
        if (isMounted) {
          setErrorMessage(
            error instanceof Error
              ? error.message
              : "Unable to load the student profile.",
          );
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      isMounted = false;
    };
  }, [studentId]);

  if (isLoading) {
    return (
      <LoadingStatus label="Loading student profile" className="space-y-4">
        <SkeletonHeading />
        <MetricSkeletons count={3} />
        <div className="grid gap-4 lg:grid-cols-2">
          <RecordSkeleton />
          <RecordSkeleton />
        </div>
      </LoadingStatus>
    );
  }

  if (errorMessage || !student) {
    return (
      <div className="space-y-4">
        <div className="rounded-md border border-destructive/50 bg-destructive/10 p-4 text-destructive-foreground dark:border-destructive-border dark:bg-destructive">
          {errorMessage ?? "Student profile could not be loaded."}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between space-y-2 mb-8">
        <div className="space-y-1">
          <Link
            href="/dashboard/supervisor/students"
            className="inline-flex items-center text-sm font-medium text-muted-foreground transition-colors hover:text-foreground mb-4"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Roster
          </Link>
          <h1 className="dashboard-page-title">{student.user.displayName}</h1>
          <p className="text-muted-foreground">
            {student.user.email} · {student.programType} Researcher
            {student.academicStatus === "GRADUATED" ? " · Graduated" : ""}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Programme
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{student.programType}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Academic Status
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{student.academicStatus}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Enrolled Since
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatDateLabel(student.enrollmentDate)}</div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-7">
        <Card className="min-w-0 lg:col-span-3">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5 shrink-0" />
              Research Proposals
            </CardTitle>
            <CardDescription>
              View proposal submissions and approval history.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="h-auto min-h-10 w-full whitespace-normal text-center">
              <Link href="/dashboard/supervisor/applications">View Proposal Work</Link>
            </Button>
          </CardContent>
        </Card>

        <Card className="min-w-0 lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5 shrink-0" />
              Progress Reports
            </CardTitle>
            <CardDescription>
              Monitor submitted reports, documents, and released feedback.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="h-auto min-h-10 w-full whitespace-normal text-center">
              <Link href="/dashboard/supervisor/progress-reports">Open Progress Reports</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
