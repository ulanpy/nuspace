// After release, additions to these conditions require a new version.
export const PROFILE_PUBLICATION_V1 = {
  version: "profile-v1",
  summary: {
    internal:
      "Signed-in Nuspace members can find your name, handle, photo and bio in People and search.",
    public:
      "Anyone, even without signing in, can find your name, handle, photo and bio in People and search.",
    profile:
      "Your profile also shows your banner, links and pages they can already access. Your email stays hidden.",
  },
  section: {
    id: "profile-publication-v1",
    title: "Optional Profile Publication",
    description:
      "Your profile starts private. You can choose to share it with signed-in Nuspace members or make it public to anyone, including people who are signed out. You can keep it private and use the other features of Nuspace.",
    points: [
      "If you publish your profile, the selected audience can see your name, confirmed handle, photo and bio in People and search, including AI Overview when it cites your profile. The profile page can also display your banner, links and pages the visitor already has permission to view. Your display name and fallback photo may come from Google sign-in.",
      "We record your account, selected audience, time of the decision and the version of the publication notice. You can withdraw permission to display the profile by switching to Private in Profile Settings.",
    ],
  },
}
