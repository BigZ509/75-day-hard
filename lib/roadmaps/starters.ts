/** These generic documents go through the same validator as a manual JSON import. */
export const ROADMAP_STARTERS = [
  {
    id: "study-plan",
    doc: {
      schemaVersion: 1,
      title: "Study Plan",
      description: "Two weeks to set a study goal, practice, and review what you learned.",
      durationDays: 14,
      milestones: [
        {
          title: "Set your study routine",
          startDayOffset: 0,
          tasks: [
            { title: "Choose a topic and a learning goal", dayOffset: 0 },
            { title: "Study the basics and write a short summary", dayOffset: 2, estimatedMinutes: 25 },
          ],
        },
        {
          title: "Practice and review",
          startDayOffset: 7,
          tasks: [
            { title: "Complete a practice exercise", dayOffset: 7, estimatedMinutes: 25 },
            { title: "Review your notes and list what to study next", dayOffset: 12 },
          ],
        },
      ],
    },
  },
  {
    id: "personal-project",
    doc: {
      schemaVersion: 1,
      title: "Personal Project",
      description: "Two weeks to define a small project, make a first version, and reflect on the result.",
      durationDays: 14,
      milestones: [
        {
          title: "Scope the project",
          startDayOffset: 0,
          tasks: [
            { title: "Describe what you want to finish", dayOffset: 0 },
            { title: "List the steps and gather what you need", dayOffset: 2 },
          ],
        },
        {
          title: "Make and review",
          startDayOffset: 7,
          tasks: [
            { title: "Make a first version", dayOffset: 7 },
            { title: "Review the result and choose a next step", dayOffset: 12 },
          ],
        },
      ],
    },
  },
] as const
