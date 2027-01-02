/** The width and spacing of the home page's sections. */
export const HomeLayout = ({ children }: { children: React.ReactNode }) => (
  <div className="container mx-auto flex max-w-6xl flex-col gap-12 px-4 py-6 sm:gap-16 sm:py-10">
    {children}
  </div>
);
