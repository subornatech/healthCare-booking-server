
import { Router } from "express";
import { OperatorRoutes } from "../modules/operator/operator.route";

const router = Router();

const moduleRoutes = [
  {
    path: "/operators",
    route: OperatorRoutes,
  },
];

moduleRoutes.forEach((route) => {
  router.use(route.path, route.route);
});

export default router;
